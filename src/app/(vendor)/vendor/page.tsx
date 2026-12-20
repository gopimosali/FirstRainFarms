import { desc, eq, sql } from 'drizzle-orm';
import { requireVendorScope } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { advanceVendorOrderStatusAction } from './actions';

export const dynamic = 'force-dynamic';

export default async function VendorDashboardPage() {
  const { vendorId } = await requireVendorScope('orders:read');
  const db = getDb();

  const [[vendor], orders, [ledgerBal]] = await Promise.all([
    db.select().from(schema.vendors).where(eq(schema.vendors.id, vendorId)).limit(1),
    db
      .select()
      .from(schema.vendorOrders)
      .where(eq(schema.vendorOrders.vendorId, vendorId))
      .orderBy(desc(schema.vendorOrders.createdAt))
      .limit(30),
    db
      .select({
        balancePaise: sql<number>`COALESCE(SUM(${schema.vendorLedgerEntries.amountPaise}), 0)::bigint`,
      })
      .from(schema.vendorLedgerEntries)
      .where(eq(schema.vendorLedgerEntries.vendorId, vendorId)),
  ]);

  return (
    <div className="space-y-6">
      <div className="frf-paper-card rounded-3xl p-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-frf-terracotta">
          {vendor?.village}, {vendor?.state}
        </p>
        <h1 className="mt-1 font-heading text-2xl font-bold text-frf-forest">
          {vendor?.businessName ?? 'Producer Portal'}
        </h1>
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-frf-forest/10 pt-4">
          <div>
            <p className="text-[11px] text-frf-forest/65">Unsettled / Payable Ledger</p>
            <p className="font-heading text-xl font-bold tabular-nums text-frf-forest">
              {formatInrFromPaise(Number(ledgerBal?.balancePaise ?? 0))}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-frf-forest/65">FSSAI Valid Until</p>
            <p className="font-mono text-sm font-bold text-frf-forest">
              {vendor?.fssaiExpiresAt ?? '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Mobile-First Pack Queue (44px+ touch buttons) */}
      <section className="space-y-3">
        <h2 className="font-heading text-lg font-bold text-frf-forest">Your Pack Queue</h2>
        {orders.length === 0 ? (
          <div className="frf-paper-card rounded-2xl p-6 text-center text-sm text-frf-forest/70">
            No orders assigned to your village yet.
          </div>
        ) : (
          orders.map((vo) => (
            <div key={vo.id} className="frf-paper-card rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-sm font-bold text-frf-forest">{vo.subOrderNumber}</p>
                <span className="rounded-full bg-frf-forest/10 px-2.5 py-1 text-[11px] font-semibold text-frf-forest">
                  {vo.fulfillmentStatus}
                </span>
              </div>
              <p className="mt-1 text-xs text-frf-forest/70">
                Mode: {vo.fulfillmentMode} · Net Payable:{' '}
                <strong>{formatInrFromPaise(vo.netPayablePaise)}</strong>
              </p>

              {(vo.fulfillmentStatus === 'UNFULFILLED' ||
                vo.fulfillmentStatus === 'BATCHED_FOR_EXPORT' ||
                vo.fulfillmentStatus === 'PACKING') && (
                <form action={advanceVendorOrderStatusAction} className="mt-3 flex gap-2">
                  <input type="hidden" name="vendor_order_id" value={vo.id} />
                  {vo.fulfillmentStatus !== 'PACKING' && (
                    <button
                      type="submit"
                      name="next_status"
                      value="PACKING"
                      className="min-h-11 flex-1 rounded-full border border-frf-forest/25 bg-white px-4 text-xs font-semibold text-frf-forest"
                    >
                      Start Packing
                    </button>
                  )}
                  <button
                    type="submit"
                    name="next_status"
                    value="READY_TO_SHIP"
                    className="min-h-11 flex-1 rounded-full bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
                  >
                    Mark Ready to Ship
                  </button>
                </form>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
