import { desc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import {
  ConsolePageHeader,
  MetricCard,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function StaffOperationsDeskPage() {
  const session = await getFreshSessionWithPermissions();
  const db = getDb();

  const [pendingProducts, ordersNeedingAction, openClaims, recentAudit] = await Promise.all([
    db
      .select({
        id: schema.products.id,
        title: schema.products.title,
        approvalStatus: schema.products.approvalStatus,
        createdAt: schema.products.createdAt,
        vendorName: schema.vendors.businessName,
      })
      .from(schema.products)
      .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
      .where(eq(schema.products.approvalStatus, 'PENDING_REVIEW'))
      .orderBy(desc(schema.products.createdAt))
      .limit(10),
    db
      .select()
      .from(schema.orders)
      .where(
        sql`${schema.orders.paymentStatus} = 'PENDING' OR (${schema.orders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED') AND ${schema.orders.fulfillmentStatus} IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP','PARTIALLY_SHIPPED'))`,
      )
      .orderBy(desc(schema.orders.createdAt))
      .limit(10),
    db
      .select({
        id: schema.claims.id,
        reason: schema.claims.reason,
        status: schema.claims.status,
        createdAt: schema.claims.createdAt,
        orderNumber: schema.orders.orderNumber,
      })
      .from(schema.claims)
      .innerJoin(schema.orders, eq(schema.claims.orderId, schema.orders.id))
      .where(eq(schema.claims.status, 'REQUESTED'))
      .orderBy(desc(schema.claims.createdAt))
      .limit(10),
    db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.createdAt)).limit(8),
  ]);

  const canApprove = session?.permissions.has('products:approve') ?? false;
  const canFulfill = session?.permissions.has('orders:fulfill') ?? false;
  const canResolveClaims = session?.permissions.has('claims:resolve') ?? false;

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Team Operations Desk"
        description={`Signed in as ${session?.user.name ?? 'Team Member'} · ${session?.permissions.size ?? 0} permissions active.`}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Pending Product Approvals"
          value={pendingProducts.length}
          subtext="Vendor submissions awaiting moderation"
          href={canApprove ? '/staff/approvals' : '/admin/products'}
          tone={pendingProducts.length > 0 ? 'alert' : 'default'}
        />
        <MetricCard
          label="Orders Needing Attention"
          value={ordersNeedingAction.length}
          subtext="Pending payment or ready to dispatch"
          href={canFulfill ? '/staff/fulfillment' : '/admin/orders'}
          tone={ordersNeedingAction.length > 0 ? 'alert' : 'default'}
        />
        <MetricCard
          label="Open Support Claims"
          value={openClaims.length}
          subtext="24-hour replacement & claim SLA"
          href={canResolveClaims ? '/staff/support' : '/admin/returns'}
          tone={openClaims.length > 0 ? 'alert' : 'default'}
        />
        <MetricCard
          label="Recent Ops Activity"
          value={recentAudit.length}
          subtext="Recent team actions recorded"
          href="/admin/audit"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {/* Orders Queue */}
        <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <div className="flex items-center justify-between border-b border-frf-forest/10 px-4 py-3">
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Orders Requiring Action
            </h2>
            <Link
              href="/staff/fulfillment"
              className="text-xs font-semibold text-frf-terracotta hover:underline"
            >
              Open fulfillment queue →
            </Link>
          </div>
          <div className="divide-y divide-frf-forest/8">
            {ordersNeedingAction.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-frf-forest/60">
                All orders are caught up!
              </p>
            ) : (
              ordersNeedingAction.map((o) => (
                <Link
                  key={o.id}
                  href={`/admin/orders/${o.id}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-xs hover:bg-frf-cream/40"
                >
                  <div>
                    <p className="font-mono font-bold text-frf-forest">{o.orderNumber}</p>
                    <p className="text-[11px] text-frf-forest/60">
                      {o.customerName} · {o.destinationCountryCode}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={o.paymentStatus} />
                    <StatusBadge status={o.fulfillmentStatus} />
                    <span className="font-semibold tabular-nums">
                      {formatInrFromPaise(o.grandTotalPaise)}
                    </span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>

        {/* Catalog Moderation & Claims */}
        <div className="space-y-5">
          <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
            <div className="flex items-center justify-between border-b border-frf-forest/10 px-4 py-3">
              <h2 className="font-heading text-sm font-bold text-frf-forest">
                Pending Product Reviews
              </h2>
              <Link
                href="/staff/approvals"
                className="text-xs font-semibold text-frf-terracotta hover:underline"
              >
                Moderation queue →
              </Link>
            </div>
            <div className="divide-y divide-frf-forest/8">
              {pendingProducts.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-frf-forest/60">
                  No vendor submissions pending review.
                </p>
              ) : (
                pendingProducts.map((p) => (
                  <Link
                    key={p.id}
                    href={`/admin/products/${p.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-frf-cream/40"
                  >
                    <div>
                      <p className="font-semibold text-frf-forest">{p.title}</p>
                      <p className="text-[11px] text-frf-forest/60">{p.vendorName}</p>
                    </div>
                    <StatusBadge status={p.approvalStatus} />
                  </Link>
                ))
              )}
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
            <div className="flex items-center justify-between border-b border-frf-forest/10 px-4 py-3">
              <h2 className="font-heading text-sm font-bold text-frf-forest">
                Open Breakage &amp; Support Claims
              </h2>
              <Link
                href="/staff/support"
                className="text-xs font-semibold text-frf-terracotta hover:underline"
              >
                Support queue →
              </Link>
            </div>
            <div className="divide-y divide-frf-forest/8">
              {openClaims.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-frf-forest/60">
                  Zero open customer claims right now.
                </p>
              ) : (
                openClaims.map((c) => (
                  <Link
                    key={c.id}
                    href={`/admin/returns/${c.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-frf-cream/40"
                  >
                    <div>
                      <p className="font-mono font-bold text-frf-forest">{c.orderNumber}</p>
                      <p className="text-[11px] text-frf-forest/60">{c.reason.replace(/_/g, ' ')}</p>
                    </div>
                    <StatusBadge status={c.status} />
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
