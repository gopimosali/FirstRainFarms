import { desc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function AdminCommandCenterPage() {
  await requirePermission('reports:view');
  const db = getDb();

  const [orderStats] = await db
    .select({
      totalOrders: sql<number>`count(*)::int`,
      paidGmvPaise: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.paymentStatus} = 'PAID' THEN ${schema.orders.grandTotalPaise} ELSE 0 END), 0)::bigint`,
      pendingPayment: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.paymentStatus} = 'PENDING' THEN 1 ELSE 0 END), 0)::int`,
      readyToShip: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.paymentStatus} = 'PAID' AND ${schema.orders.fulfillmentStatus} IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP') THEN 1 ELSE 0 END), 0)::int`,
      exportOrders: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.isExport} THEN 1 ELSE 0 END), 0)::int`,
    })
    .from(schema.orders);

  const [vendorStats] = await db
    .select({
      activeVendors: sql<number>`COALESCE(SUM(CASE WHEN ${schema.vendors.status} = 'ACTIVE' THEN 1 ELSE 0 END), 0)::int`,
    })
    .from(schema.vendors);

  const [claimStats] = await db
    .select({
      openClaims: sql<number>`count(*)::int`,
    })
    .from(schema.claims)
    .where(eq(schema.claims.status, 'REQUESTED'));

  const [outboxStats] = await db
    .select({
      pendingEvents: sql<number>`count(*)::int`,
    })
    .from(schema.domainOutboxEvents)
    .where(eq(schema.domainOutboxEvents.status, 'PENDING'));

  const recentOrders = await db
    .select()
    .from(schema.orders)
    .orderBy(desc(schema.orders.createdAt))
    .limit(8);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
            Command Center
          </h1>
          <p className="mt-1 text-sm text-frf-forest/70">
            Live operational snapshot across domestic orders, Friday international export batches,
            and village producers.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/orders?queue=pending_payment"
            className="rounded-full bg-frf-ochre/25 px-4 py-2 text-xs font-bold text-frf-forest hover:bg-frf-ochre/40"
          >
            Pending UPI Verification: {orderStats?.pendingPayment ?? 0} →
          </Link>
          <Link
            href="/admin/orders?queue=to_ship"
            className="rounded-full bg-frf-terracotta px-4 py-2 text-xs font-bold text-white hover:bg-frf-forest"
          >
            Ready to Ship: {orderStats?.readyToShip ?? 0} →
          </Link>
          <Link
            href="/admin/settings"
            className="rounded-full border border-frf-forest/20 bg-white px-4 py-2 text-xs font-semibold text-frf-forest hover:border-frf-forest"
          >
            UPI / Bank Settings
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="frf-paper-card rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-frf-terracotta">
            Paid GMV
          </p>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-frf-forest">
            {formatInrFromPaise(Number(orderStats?.paidGmvPaise ?? 0))}
          </p>
          <p className="mt-1 text-xs text-frf-forest/65">
            {orderStats?.totalOrders ?? 0} total orders ({orderStats?.exportOrders ?? 0} export)
          </p>
        </div>

        <div className="frf-paper-card rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-frf-terracotta">
            Active Villages
          </p>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-frf-forest">
            {vendorStats?.activeVendors ?? 0}
          </p>
          <p className="mt-1 text-xs text-frf-forest/65">FSSAI-monitored producers</p>
        </div>

        <div className="frf-paper-card rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-frf-terracotta">
            Open Damage Claims
          </p>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-frf-forest">
            {claimStats?.openClaims ?? 0}
          </p>
          <p className="mt-1 text-xs text-frf-forest/65">48-hour replacement SLA</p>
        </div>

        <div className="frf-paper-card rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-frf-terracotta">
            Pending Outbox Events
          </p>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-frf-forest">
            {outboxStats?.pendingEvents ?? 0}
          </p>
          <p className="mt-1 text-xs text-frf-forest/65">Drained every 2 min via Inngest</p>
        </div>
      </div>

      <section className="frf-paper-card overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-frf-forest/10 px-5 py-4">
          <h2 className="font-heading text-lg font-bold text-frf-forest">Recent Orders</h2>
          <Link href="/admin/orders" className="text-xs font-semibold text-frf-terracotta underline">
            View all →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-frf-cream-dark/60 text-frf-forest/75 uppercase">
              <tr>
                <th className="px-4 py-3">Order #</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Country</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Fulfillment</th>
                <th className="px-4 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/10">
              {recentOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-frf-forest/60">
                    No orders recorded yet.
                  </td>
                </tr>
              ) : (
                recentOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-mono font-bold text-frf-forest">{o.orderNumber}</td>
                    <td className="px-4 py-3">{o.customerName}</td>
                    <td className="px-4 py-3">{o.destinationCountryCode}</td>
                    <td className="px-4 py-3">{o.paymentStatus}</td>
                    <td className="px-4 py-3">{o.fulfillmentStatus}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatInrFromPaise(o.grandTotalPaise)}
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
