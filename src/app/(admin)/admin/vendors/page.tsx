import { asc, eq, sql } from 'drizzle-orm';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function AdminVendorsPage() {
  await requirePermission('vendors:manage');
  const db = getDb();
  const todayIst = getTodayIstIso();

  const vendors = await db
    .select({
      vendor: schema.vendors,
      balancePaise: sql<number>`COALESCE(SUM(${schema.vendorLedgerEntries.amountPaise}), 0)::bigint`,
    })
    .from(schema.vendors)
    .leftJoin(schema.vendorLedgerEntries, eq(schema.vendorLedgerEntries.vendorId, schema.vendors.id))
    .groupBy(schema.vendors.id)
    .orderBy(asc(schema.vendors.businessName));

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-2xl font-bold text-frf-forest">
        Village Producers &amp; Ledger Balances
      </h1>
      <div className="frf-paper-card overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-frf-cream-dark/60 text-frf-forest/75 uppercase">
            <tr>
              <th className="px-4 py-3">Producer</th>
              <th className="px-4 py-3">Village / State</th>
              <th className="px-4 py-3">Tax Model</th>
              <th className="px-4 py-3">FSSAI Expiry</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Ledger Payable</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-frf-forest/10">
            {vendors.map(({ vendor, balancePaise }) => {
              const expired = vendor.fssaiExpiresAt < todayIst;
              return (
                <tr key={vendor.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-frf-forest">{vendor.businessName}</p>
                    <p className="text-[11px] text-frf-forest/60">{vendor.contactEmail}</p>
                  </td>
                  <td className="px-4 py-3">
                    {vendor.village}, {vendor.state} ({vendor.stateCode})
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px]">{vendor.taxModel}</td>
                  <td className={`px-4 py-3 font-mono ${expired ? 'font-bold text-frf-terracotta' : ''}`}>
                    {vendor.fssaiExpiresAt} {expired ? '(GATED)' : ''}
                  </td>
                  <td className="px-4 py-3 font-semibold">{vendor.status}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatInrFromPaise(Number(balancePaise ?? 0))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
