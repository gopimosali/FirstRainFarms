import { desc, eq, sql } from 'drizzle-orm';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  MetricCard,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireAnyVendorScope } from '@/lib/auth/guards';
import { VENDOR_ALLOWED_PERMISSIONS } from '@/lib/auth/permissions';
import { getDb, schema } from '@/lib/db';
import { formatFulfillmentMode } from '@/lib/shipping/fulfillment-labels';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { advanceVendorOrderStatusAction } from './actions';

export const dynamic = 'force-dynamic';

export default async function VendorDashboardPage() {
  const { vendorId } = await requireAnyVendorScope(Array.from(VENDOR_ALLOWED_PERMISSIONS));
  const db = getDb();

  const [[vendor], orders, [ledgerBal], [productStats], [revStats]] = await Promise.all([
    db.select().from(schema.vendors).where(eq(schema.vendors.id, vendorId)).limit(1),
    db
      .select()
      .from(schema.vendorOrders)
      .where(eq(schema.vendorOrders.vendorId, vendorId))
      .orderBy(desc(schema.vendorOrders.createdAt))
      .limit(12),
    db
      .select({
        balancePaise: sql<number>`COALESCE(SUM(${schema.vendorLedgerEntries.amountPaise}), 0)::bigint`,
      })
      .from(schema.vendorLedgerEntries)
      .where(eq(schema.vendorLedgerEntries.vendorId, vendorId)),
    db
      .select({
        total: sql<number>`count(*)::int`,
        approved: sql<number>`COALESCE(SUM(CASE WHEN ${schema.products.approvalStatus} = 'APPROVED' THEN 1 ELSE 0 END), 0)::int`,
        pending: sql<number>`COALESCE(SUM(CASE WHEN ${schema.products.approvalStatus} = 'PENDING_REVIEW' THEN 1 ELSE 0 END), 0)::int`,
      })
      .from(schema.products)
      .where(eq(schema.products.vendorId, vendorId)),
    db
      .select({
        totalOrders: sql<number>`count(*)::int`,
        netEarningsPaise: sql<number>`COALESCE(SUM(CASE WHEN ${schema.vendorOrders.paymentStatus} = 'PAID' THEN ${schema.vendorOrders.netPayablePaise} ELSE 0 END), 0)::bigint`,
        pendingFulfillment: sql<number>`COALESCE(SUM(CASE WHEN ${schema.vendorOrders.paymentStatus} = 'PAID' AND ${schema.vendorOrders.fulfillmentStatus} IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING') THEN 1 ELSE 0 END), 0)::int`,
      })
      .from(schema.vendorOrders)
      .where(eq(schema.vendorOrders.vendorId, vendorId)),
  ]);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={vendor?.businessName ?? 'Producer Dashboard'}
        description={`${vendor?.village ?? ''}, ${vendor?.state ?? ''} · Commission ${((vendor?.commissionBps ?? 1500) / 100).toFixed(1)}% · FSSAI ${vendor?.fssaiExempt ? 'exempt (primary producer)' : `valid until ${vendor?.fssaiExpiresAt ?? '—'}`}`}
        actions={
          <Link
            href="/vendor/products/create"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <Plus className="h-4 w-4" />
            Submit Product
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Net Paid Earnings"
          value={formatInrFromPaise(Number(revStats?.netEarningsPaise ?? 0))}
          subtext={`${revStats?.totalOrders ?? 0} total sub-orders`}
          href="/vendor/payouts"
          tone="success"
        />
        <MetricCard
          label="Payable Ledger Balance"
          value={formatInrFromPaise(Number(ledgerBal?.balancePaise ?? 0))}
          subtext="Ready for your next bank payout"
          href="/vendor/payouts"
        />
        <MetricCard
          label="Pending Fulfillment"
          value={revStats?.pendingFulfillment ?? 0}
          subtext="Orders to pack & mark ready"
          href="/vendor/orders"
          tone={(revStats?.pendingFulfillment ?? 0) > 0 ? 'alert' : 'default'}
        />
        <MetricCard
          label="My Catalog Products"
          value={productStats?.total ?? 0}
          subtext={`${productStats?.approved ?? 0} live · ${productStats?.pending ?? 0} in review`}
          href="/vendor/products"
        />
      </div>

      {/* Pack Queue */}
      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="flex items-center justify-between border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">Recent Sub-Orders &amp; Pack Queue</h2>
          <Link href="/vendor/orders" className="text-xs font-semibold text-frf-terracotta hover:underline">
            View all orders →
          </Link>
        </div>
        <div className="divide-y divide-frf-forest/8">
          {orders.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-frf-forest/60">
              No sub-orders assigned to your village yet.
            </p>
          ) : (
            orders.map((vo) => (
              <div
                key={vo.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div>
                  <Link
                    href={`/vendor/orders/${vo.id}`}
                    className="font-mono font-bold text-frf-forest hover:text-frf-terracotta hover:underline"
                  >
                    {vo.subOrderNumber}
                  </Link>
                  <p className="text-[11px] text-frf-forest/65">
                    {formatFulfillmentMode(vo.fulfillmentMode)} · Net Payable:{' '}
                    <strong>{formatInrFromPaise(vo.netPayablePaise)}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={vo.paymentStatus} />
                  <StatusBadge status={vo.fulfillmentStatus} />
                  {vo.paymentStatus === 'PAID' &&
                    (vo.fulfillmentStatus === 'UNFULFILLED' ||
                      vo.fulfillmentStatus === 'BATCHED_FOR_EXPORT' ||
                      vo.fulfillmentStatus === 'PACKING') && (
                      <form action={advanceVendorOrderStatusAction} className="inline-flex gap-1.5">
                        <input type="hidden" name="vendor_order_id" value={vo.id} />
                        {vo.fulfillmentStatus !== 'PACKING' && (
                          <button
                            type="submit"
                            name="next_status"
                            value="PACKING"
                            className="h-8 rounded-md border border-frf-forest/25 bg-white px-2.5 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                          >
                            Start Packing
                          </button>
                        )}
                        <button
                          type="submit"
                          name="next_status"
                          value="READY_TO_SHIP"
                          className="h-8 rounded-md bg-frf-forest px-2.5 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                        >
                          Mark Ready
                        </button>
                      </form>
                    )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
