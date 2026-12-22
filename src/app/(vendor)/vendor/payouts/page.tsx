import { desc, eq, sql } from 'drizzle-orm';
import {
  ConsolePageHeader,
  MetricCard,
} from '@/components/console/ConsolePrimitives';
import { requireVendorScope } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function VendorPayoutsPage() {
  const { vendorId } = await requireVendorScope('orders:read');
  const db = getDb();

  const [[bal], entries, batches] = await Promise.all([
    db
      .select({
        balancePaise: sql<number>`COALESCE(SUM(${schema.vendorLedgerEntries.amountPaise}), 0)::bigint`,
      })
      .from(schema.vendorLedgerEntries)
      .where(eq(schema.vendorLedgerEntries.vendorId, vendorId)),
    db
      .select()
      .from(schema.vendorLedgerEntries)
      .where(eq(schema.vendorLedgerEntries.vendorId, vendorId))
      .orderBy(desc(schema.vendorLedgerEntries.createdAt))
      .limit(50),
    db
      .select()
      .from(schema.vendorPayoutBatches)
      .where(eq(schema.vendorPayoutBatches.vendorId, vendorId))
      .orderBy(desc(schema.vendorPayoutBatches.createdAt))
      .limit(20),
  ]);

  const totalSettledPaise = batches
    .filter((b) => b.status === 'PAID')
    .reduce((sum, b) => sum + b.totalAmountPaise, 0);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="My Earnings & Payouts"
        description="Track what you earn from each order. India orders settle 48 hours after delivery; international orders settle once checked at our hub."
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <MetricCard
          label="Current Payable Balance"
          value={formatInrFromPaise(Number(bal?.balancePaise ?? 0))}
          subtext="Ready for your next bank payout"
          tone="success"
        />
        <MetricCard
          label="Total Settled Payouts"
          value={formatInrFromPaise(totalSettledPaise)}
          subtext={`${batches.length} payout batch${batches.length === 1 ? '' : 'es'}`}
        />
      </div>

      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">Ledger Entries</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Note / Payment Ref</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-frf-forest/60">
                    No ledger entries posted yet.
                  </td>
                </tr>
              ) : (
                entries.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {e.createdAt.toISOString().slice(0, 10)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] font-semibold">
                      {e.entryType}
                    </td>
                    <td className="px-4 py-2.5 text-frf-forest/75">{e.note ?? '—'}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-bold ${
                        e.amountPaise >= 0 ? 'text-emerald-800' : 'text-rose-700'
                      }`}
                    >
                      {e.amountPaise >= 0 ? '+' : ''}
                      {formatInrFromPaise(e.amountPaise)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
