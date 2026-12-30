import { desc, eq, sql } from 'drizzle-orm';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  MetricCard,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireAnyPermission } from '@/lib/auth/guards';
import { ALL_PERMISSIONS, type Permission } from '@/lib/auth/permissions';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  await requireAnyPermission(Array.from(ALL_PERMISSIONS) as Permission[]);
  const db = getDb();
  const todayIso = getTodayIstIso();
  const expiryWarnIso = addDaysIso(todayIso, 30);

  const [kpiRows, recentOrders, lowStockBatches, topProducts] = await Promise.all([
    db.execute<{
      total_orders: number;
      gross_sales_paise: string;
      refunded_paise: string;
      pending_payment: number;
      ready_to_ship: number;
      export_orders: number;
      total_products: number;
      approved_products: number;
      pending_review: number;
      active_vendors: number;
      pending_vendors: number;
      open_claims: number;
    }>(sql`
      SELECT
        (SELECT count(*)::int FROM public.orders) AS total_orders,
        (SELECT COALESCE(SUM(CASE WHEN payment_status IN ('PAID','PARTIALLY_REFUNDED','REFUNDED') THEN grand_total_paise ELSE 0 END), 0)::bigint FROM public.orders) AS gross_sales_paise,
        (SELECT COALESCE(SUM(refunded_total_paise), 0)::bigint FROM public.orders) AS refunded_paise,
        (SELECT COALESCE(SUM(CASE WHEN payment_status = 'PENDING' THEN 1 ELSE 0 END), 0)::int FROM public.orders) AS pending_payment,
        (SELECT COALESCE(SUM(CASE WHEN payment_status IN ('PAID','PARTIALLY_REFUNDED') AND fulfillment_status IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP','PARTIALLY_SHIPPED') THEN 1 ELSE 0 END), 0)::int FROM public.orders) AS ready_to_ship,
        (SELECT COALESCE(SUM(CASE WHEN is_export THEN 1 ELSE 0 END), 0)::int FROM public.orders) AS export_orders,
        (SELECT count(*)::int FROM public.products) AS total_products,
        (SELECT COALESCE(SUM(CASE WHEN approval_status = 'APPROVED' THEN 1 ELSE 0 END), 0)::int FROM public.products) AS approved_products,
        (SELECT COALESCE(SUM(CASE WHEN approval_status = 'PENDING_REVIEW' THEN 1 ELSE 0 END), 0)::int FROM public.products) AS pending_review,
        (SELECT COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END), 0)::int FROM public.vendors) AS active_vendors,
        (SELECT COALESCE(SUM(CASE WHEN status = 'PENDING_APPROVAL' THEN 1 ELSE 0 END), 0)::int FROM public.vendors) AS pending_vendors,
        (SELECT count(*)::int FROM public.claims WHERE status = 'REQUESTED') AS open_claims
    `),
    db.select().from(schema.orders).orderBy(desc(schema.orders.createdAt)).limit(8),
    db
      .select({
        batchId: schema.productBatches.id,
        batchCode: schema.productBatches.batchCode,
        onHand: schema.productBatches.onHand,
        reserved: schema.productBatches.reserved,
        expiryDate: schema.productBatches.expiryDate,
        variantLabel: schema.productVariants.label,
        sku: schema.productVariants.sku,
        productId: schema.products.id,
        productTitle: schema.products.title,
      })
      .from(schema.productBatches)
      .innerJoin(schema.productVariants, eq(schema.productBatches.variantId, schema.productVariants.id))
      .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
      .where(
        sql`${schema.productBatches.status} = 'ACTIVE' AND ((${schema.productBatches.onHand} - ${schema.productBatches.reserved}) <= 10 OR ${schema.productBatches.expiryDate} <= ${expiryWarnIso})`,
      )
      .limit(8),
    db
      .select({
        productId: schema.orderItems.productId,
        title: schema.orderItems.productTitleSnapshot,
        unitsSold: sql<number>`COALESCE(SUM(${schema.orderItems.quantity}), 0)::int`,
        revenuePaise: sql<number>`COALESCE(SUM(${schema.orderItems.lineTotalPaise}), 0)::bigint`,
      })
      .from(schema.orderItems)
      .groupBy(schema.orderItems.productId, schema.orderItems.productTitleSnapshot)
      .orderBy(desc(sql`SUM(${schema.orderItems.lineTotalPaise})`))
      .limit(5),
  ]);

  const kpi = kpiRows.rows[0];
  const orderStats = {
    totalOrders: Number(kpi?.total_orders ?? 0),
    grossSalesPaise: Number(kpi?.gross_sales_paise ?? 0),
    refundedPaise: Number(kpi?.refunded_paise ?? 0),
    pendingPayment: Number(kpi?.pending_payment ?? 0),
    readyToShip: Number(kpi?.ready_to_ship ?? 0),
    exportOrders: Number(kpi?.export_orders ?? 0),
  };
  const productStats = {
    totalProducts: Number(kpi?.total_products ?? 0),
    approvedProducts: Number(kpi?.approved_products ?? 0),
    pendingReview: Number(kpi?.pending_review ?? 0),
  };
  const vendorStats = {
    activeVendors: Number(kpi?.active_vendors ?? 0),
    pendingVendors: Number(kpi?.pending_vendors ?? 0),
  };
  const claimStats = {
    openClaims: Number(kpi?.open_claims ?? 0),
  };

  const grossPaise = Number(orderStats?.grossSalesPaise ?? 0);
  const netPaise = Math.max(0, grossPaise - Number(orderStats?.refundedPaise ?? 0));

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Platform Overview"
        description="Real-time commerce health across domestic orders, Friday international export batches, catalog approvals, and village producers."
        actions={
          <>
            <Link
              href="/admin/products/create"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Product
            </Link>
            <Link
              href="/admin/vendors/create"
              className="inline-flex h-9 items-center rounded-lg border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
            >
              Register Vendor
            </Link>
          </>
        }
      />

      {/* Primary KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <MetricCard
          label="Gross Sales"
          value={formatInrFromPaise(grossPaise)}
          subtext={`${orderStats?.totalOrders ?? 0} total orders`}
          href="/admin/reports"
          tone="success"
        />
        <MetricCard
          label="Net Sales"
          value={formatInrFromPaise(netPaise)}
          subtext={`Refunded ${formatInrFromPaise(Number(orderStats?.refundedPaise ?? 0))}`}
          href="/admin/payments"
        />
        <MetricCard
          label="Pending UPI / Payment"
          value={orderStats?.pendingPayment ?? 0}
          subtext="Waiting for UPI / bank check"
          href="/admin/orders?queue=pending_payment"
          tone={(orderStats?.pendingPayment ?? 0) > 0 ? 'alert' : 'default'}
        />
        <MetricCard
          label="Ready to Ship"
          value={orderStats?.readyToShip ?? 0}
          subtext={`${orderStats?.exportOrders ?? 0} export total`}
          href="/admin/orders?queue=to_ship"
          tone={(orderStats?.readyToShip ?? 0) > 0 ? 'alert' : 'default'}
        />
        <MetricCard
          label="Catalog Products"
          value={productStats?.totalProducts ?? 0}
          subtext={`${productStats?.approvedProducts ?? 0} live · ${productStats?.pendingReview ?? 0} pending review`}
          href="/admin/products"
          tone={(productStats?.pendingReview ?? 0) > 0 ? 'alert' : 'default'}
        />
        <MetricCard
          label="Active Villages"
          value={vendorStats?.activeVendors ?? 0}
          subtext={`${vendorStats?.pendingVendors ?? 0} pending · ${claimStats?.openClaims ?? 0} open claims`}
          href="/admin/vendors"
        />
      </div>

      {/* Main Two-Column Operational Grid */}
      <div className="grid gap-5 xl:grid-cols-3">
        {/* Recent Orders Table (2/3 width on desktop) */}
        <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs xl:col-span-2">
          <div className="flex items-center justify-between border-b border-frf-forest/10 px-4 py-3">
            <div>
              <h2 className="font-heading text-sm font-bold text-frf-forest">Recent Orders</h2>
              <p className="text-[11px] text-frf-forest/60">
                Click any order number to open its dedicated management workspace
              </p>
            </div>
            <Link
              href="/admin/orders"
              className="text-xs font-semibold text-frf-terracotta hover:underline"
            >
              Manage all orders →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
                <tr>
                  <th className="px-4 py-2.5">Order #</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Dest</th>
                  <th className="px-4 py-2.5">Payment</th>
                  <th className="px-4 py-2.5">Fulfillment</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-frf-forest/8">
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-frf-forest/60">
                      No orders recorded yet. Configure your UPI details in{' '}
                      <Link href="/admin/settings" className="font-semibold text-frf-terracotta underline">
                        Store Settings
                      </Link>{' '}
                      to start accepting orders.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((o) => {
                    const attr = (o.attributionJson ?? {}) as Record<string, unknown>;
                    const submittedUtr =
                      typeof attr.manual_utr_submitted === 'string' &&
                      attr.manual_utr_submitted.length > 0
                        ? attr.manual_utr_submitted
                        : null;
                    const markedPaid =
                      attr.manual_payment_marked_paid === true || Boolean(submittedUtr);
                    const needsUtrVerification = Boolean(
                      markedPaid &&
                        (o.paymentStatus === 'PENDING' || o.paymentStatus === 'EXPIRED') &&
                        o.fulfillmentStatus !== 'CANCELLED',
                    );

                    return (
                      <tr
                        key={o.id}
                        className={
                          needsUtrVerification
                            ? 'bg-amber-50/75 hover:bg-amber-100/60'
                            : 'hover:bg-frf-cream/35'
                        }
                      >
                        <td
                          className={`px-4 py-2.5 ${
                            needsUtrVerification ? 'border-l-4 border-l-amber-500' : ''
                          }`}
                        >
                          <Link
                            href={`/admin/orders/${o.id}`}
                            className="font-mono font-bold text-frf-forest hover:text-frf-terracotta hover:underline"
                          >
                            {o.orderNumber}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-frf-forest">{o.customerName}</p>
                          <p className="text-[11px] text-frf-forest/55">{o.customerPhoneE164}</p>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">
                          {o.destinationCountryCode}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge status={o.paymentStatus} />
                          {needsUtrVerification && (
                            <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-amber-400 bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950 shadow-2xs">
                              <span className="relative flex h-2 w-2 shrink-0">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
                                <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-600" />
                              </span>
                              {submittedUtr ? (
                                <>
                                  <span>Verify UTR:</span>
                                  <code className="font-mono tracking-wide">{submittedUtr}</code>
                                </>
                              ) : (
                                <span>Marked Paid · Verify UPI</span>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge status={o.fulfillmentStatus} />
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                          {formatInrFromPaise(o.grandTotalPaise)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Column: Inventory Alerts + Top Products */}
        <div className="space-y-5">
          <section className="rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
            <div className="flex items-center justify-between border-b border-frf-forest/10 px-4 py-3">
              <h2 className="font-heading text-sm font-bold text-frf-forest">
                Low Stock &amp; Expiring Soon
              </h2>
              <Link
                href="/admin/inventory"
                className="text-xs font-semibold text-frf-terracotta hover:underline"
              >
                All batches →
              </Link>
            </div>
            <div className="divide-y divide-frf-forest/8">
              {lowStockBatches.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-frf-forest/60">
                  All active harvest batches have healthy stock (&gt;10) and &gt;30d shelf life.
                </p>
              ) : (
                lowStockBatches.map((b) => {
                  const avail = Math.max(0, b.onHand - b.reserved);
                  const expiringSoon = b.expiryDate <= expiryWarnIso;
                  return (
                    <Link
                      key={b.batchId}
                      href={`/admin/products/${b.productId}`}
                      className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs hover:bg-frf-cream/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-frf-forest">{b.productTitle}</p>
                        <p className="truncate text-[11px] text-frf-forest/60">
                          {b.variantLabel} · <span className="font-mono">{b.batchCode}</span>
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span
                          className={`block font-mono text-[11px] font-bold ${
                            avail <= 5 ? 'text-rose-700' : 'text-amber-700'
                          }`}
                        >
                          {avail} avail
                        </span>
                        {expiringSoon && (
                          <span className="block text-[10px] font-semibold text-frf-terracotta">
                            Exp {b.expiryDate}
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          </section>

          <section className="rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
            <div className="flex items-center justify-between border-b border-frf-forest/10 px-4 py-3">
              <h2 className="font-heading text-sm font-bold text-frf-forest">Top-Selling Products</h2>
              <Link
                href="/admin/reports"
                className="text-xs font-semibold text-frf-terracotta hover:underline"
              >
                Analytics →
              </Link>
            </div>
            <div className="divide-y divide-frf-forest/8">
              {topProducts.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-frf-forest/60">
                  Sales rankings will populate automatically once orders are placed.
                </p>
              ) : (
                topProducts.map((p) => (
                  <Link
                    key={p.productId}
                    href={`/admin/products/${p.productId}`}
                    className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs hover:bg-frf-cream/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-frf-forest">{p.title}</p>
                      <p className="text-[11px] text-frf-forest/60">{p.unitsSold} units ordered</p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums text-frf-forest">
                      {formatInrFromPaise(Number(p.revenuePaise))}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
