import { desc, inArray } from 'drizzle-orm';
import { AlertTriangle, ArrowRight, Search } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  EmptyState,
  PaginationBar,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

type QueueKey = 'all' | 'pending_payment' | 'to_ship' | 'shipped' | 'delivered' | 'cancelled';

const READY_TO_SHIP_STATES = new Set([
  'UNFULFILLED',
  'BATCHED_FOR_EXPORT',
  'PACKING',
  'READY_TO_SHIP',
  'PARTIALLY_SHIPPED',
]);

const PAGE_SIZE = 25;

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ queue?: string; q?: string; country?: string; page?: string }>;
}) {
  await requirePermission('orders:read');
  const sp = await searchParams;
  const activeQueue: QueueKey =
    sp.queue === 'pending_payment' ||
    sp.queue === 'to_ship' ||
    sp.queue === 'shipped' ||
    sp.queue === 'delivered' ||
    sp.queue === 'cancelled'
      ? sp.queue
      : 'all';
  const q = (sp.q ?? '').trim().toLowerCase();
  const countryFilter = (sp.country ?? '').trim().toUpperCase();
  const page = Math.max(1, Number(sp.page ?? 1) || 1);

  const db = getDb();
  const rows = await db.select().from(schema.orders).orderBy(desc(schema.orders.createdAt)).limit(200);
  const orderIds = rows.map((r) => r.id);

  const [allItems, allShipments, allInvoices] =
    orderIds.length > 0
      ? await Promise.all([
          db.select().from(schema.orderItems).where(inArray(schema.orderItems.orderId, orderIds)),
          db
            .select()
            .from(schema.shipments)
            .where(inArray(schema.shipments.orderId, orderIds))
            .orderBy(desc(schema.shipments.createdAt)),
          db
            .select()
            .from(schema.invoicesAndCreditNotes)
            .where(inArray(schema.invoicesAndCreditNotes.orderId, orderIds))
            .orderBy(desc(schema.invoicesAndCreditNotes.issuedAt)),
        ])
      : [[], [], []];

  const itemsByOrder = new Map<string, typeof allItems>();
  for (const item of allItems) {
    const arr = itemsByOrder.get(item.orderId) ?? [];
    arr.push(item);
    itemsByOrder.set(item.orderId, arr);
  }

  const latestShipmentByOrder = new Map<string, (typeof allShipments)[number]>();
  for (const sh of allShipments) {
    if (!latestShipmentByOrder.has(sh.orderId)) latestShipmentByOrder.set(sh.orderId, sh);
  }

  const latestInvoiceByOrder = new Map<string, (typeof allInvoices)[number]>();
  for (const inv of allInvoices) {
    if (!latestInvoiceByOrder.has(inv.orderId)) latestInvoiceByOrder.set(inv.orderId, inv);
  }

  const counts = {
    all: rows.length,
    pending_payment: rows.filter(
      (o) => o.paymentStatus === 'PENDING' && o.fulfillmentStatus !== 'CANCELLED',
    ).length,
    to_ship: rows.filter(
      (o) =>
        (o.paymentStatus === 'PAID' || o.paymentStatus === 'PARTIALLY_REFUNDED') &&
        READY_TO_SHIP_STATES.has(o.fulfillmentStatus),
    ).length,
    shipped: rows.filter((o) => o.fulfillmentStatus === 'SHIPPED').length,
    delivered: rows.filter((o) => o.fulfillmentStatus === 'DELIVERED').length,
    cancelled: rows.filter(
      (o) =>
        o.fulfillmentStatus === 'CANCELLED' ||
        o.paymentStatus === 'EXPIRED' ||
        o.paymentStatus === 'FAILED' ||
        o.paymentStatus === 'REFUNDED',
    ).length,
  };

  const filtered = rows.filter((o) => {
    if (
      activeQueue === 'pending_payment' &&
      !(o.paymentStatus === 'PENDING' && o.fulfillmentStatus !== 'CANCELLED')
    ) {
      return false;
    }
    if (
      activeQueue === 'to_ship' &&
      !(
        (o.paymentStatus === 'PAID' || o.paymentStatus === 'PARTIALLY_REFUNDED') &&
        READY_TO_SHIP_STATES.has(o.fulfillmentStatus)
      )
    ) {
      return false;
    }
    if (activeQueue === 'shipped' && o.fulfillmentStatus !== 'SHIPPED') return false;
    if (activeQueue === 'delivered' && o.fulfillmentStatus !== 'DELIVERED') return false;
    if (
      activeQueue === 'cancelled' &&
      !(
        o.fulfillmentStatus === 'CANCELLED' ||
        o.paymentStatus === 'EXPIRED' ||
        o.paymentStatus === 'FAILED' ||
        o.paymentStatus === 'REFUNDED'
      )
    ) {
      return false;
    }
    if (countryFilter === 'IN' && o.destinationCountryCode !== 'IN') return false;
    if (countryFilter === 'EXPORT' && !o.isExport) return false;
    if (q) {
      const attr = (o.attributionJson ?? {}) as Record<string, unknown>;
      const hay = [
        o.orderNumber,
        o.customerName,
        o.customerPhoneE164,
        o.razorpayPaymentId ?? '',
        String(attr.manual_utr_submitted ?? ''),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const utrToVerifyOrders = rows.filter((o) => {
    if (
      o.fulfillmentStatus === 'CANCELLED' ||
      (o.paymentStatus !== 'PENDING' && o.paymentStatus !== 'EXPIRED')
    ) {
      return false;
    }
    const attr = (o.attributionJson ?? {}) as Record<string, unknown>;
    return (
      attr.manual_payment_marked_paid === true ||
      (typeof attr.manual_utr_submitted === 'string' && attr.manual_utr_submitted.length > 0)
    );
  });

  const singleUtrOrder = utrToVerifyOrders.length === 1 ? (utrToVerifyOrders[0] ?? null) : null;

  const tabs: Array<{ key: QueueKey; label: string; count: number }> = [
    { key: 'pending_payment', label: 'Pending Payment', count: counts.pending_payment },
    { key: 'to_ship', label: 'Ready to Ship', count: counts.to_ship },
    { key: 'shipped', label: 'Shipped', count: counts.shipped },
    { key: 'delivered', label: 'Delivered', count: counts.delivered },
    { key: 'cancelled', label: 'Cancelled / Refunded', count: counts.cancelled },
    { key: 'all', label: 'All Orders', count: counts.all },
  ];

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="Sales & Orders"
        description="Open any order to confirm UPI payments, enter courier tracking, print invoices, or issue refunds."
        actions={
          <>
            <Link
              href="/api/admin/reports/export?type=orders"
              className="inline-flex h-9 items-center rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
            >
              Export Orders CSV
            </Link>
            <Link
              href="/admin/settings"
              className="inline-flex h-9 items-center rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              UPI Settings
            </Link>
          </>
        }
      />

      {/* Eye-Catching Alert when Customers Have Submitted UPI References */}
      {utrToVerifyOrders.length > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border-2 border-amber-500 border-l-[6px] bg-gradient-to-r from-amber-50 to-orange-50/80 px-4 py-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-amber-950 sm:text-sm">
                {utrToVerifyOrders.length === 1
                  ? '1 order has a customer-confirmed UPI payment waiting for verification'
                  : `${utrToVerifyOrders.length} orders have customer-confirmed UPI payments waiting for verification`}
              </p>
              <p className="text-[11px] font-medium text-amber-900/80">
                Highlighted in amber below — check your UPI app for the matching amount before confirming paid.
              </p>
            </div>
          </div>
          {singleUtrOrder ? (
            <Link
              href={`/admin/orders/${singleUtrOrder.id}`}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-bold text-frf-cream transition-colors hover:bg-frf-terracotta"
            >
              Verify {singleUtrOrder.orderNumber}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            activeQueue !== 'pending_payment' && (
              <Link
                href="/admin/orders?queue=pending_payment"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-bold text-frf-cream transition-colors hover:bg-frf-terracotta"
              >
                Review Pending Payments
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )
          )}
        </div>
      )}

      {/* Queue Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {tabs.map((tab) => {
          const isActive = activeQueue === tab.key;
          return (
            <Link
              key={tab.key}
              href={tab.key === 'all' ? '/admin/orders' : `/admin/orders?queue=${tab.key}`}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                isActive
                  ? 'bg-frf-forest text-frf-cream'
                  : 'border border-frf-forest/15 bg-white text-frf-forest hover:bg-frf-cream'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                  isActive ? 'bg-white/20 text-white' : 'bg-frf-cream text-frf-forest'
                }`}
              >
                {tab.count}
              </span>
            </Link>
          );
        })}
      </div>

      {/* Filter Bar */}
      <form
        method="GET"
        action="/admin/orders"
        className="grid gap-2.5 rounded-xl border border-frf-forest/12 bg-white p-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {activeQueue !== 'all' && <input type="hidden" name="queue" value={activeQueue} />}
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-frf-forest/45" />
          <input
            type="search"
            name="q"
            defaultValue={sp.q ?? ''}
            placeholder="Search order #, customer, phone, or payment ref..."
            className="h-9 w-full rounded-lg border border-frf-forest/18 bg-white pl-8 pr-3 text-xs"
          />
        </div>
        <select
          name="country"
          defaultValue={countryFilter}
          className="h-9 rounded-lg border border-frf-forest/18 bg-white px-2.5 text-xs"
        >
          <option value="">All Destinations</option>
          <option value="IN">Domestic (India)</option>
          <option value="EXPORT">International Export</option>
        </select>
        <div className="flex items-center gap-1.5">
          <button
            type="submit"
            className="h-9 flex-1 rounded-lg bg-frf-forest px-3 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Filter
          </button>
          {(q || countryFilter) && (
            <Link
              href={activeQueue === 'all' ? '/admin/orders' : `/admin/orders?queue=${activeQueue}`}
              className="inline-flex h-9 items-center rounded-lg border border-frf-forest/20 px-2.5 text-xs font-semibold text-frf-forest"
            >
              Reset
            </Link>
          )}
        </div>
      </form>

      {paged.length === 0 ? (
        <EmptyState
          title="No orders found in this queue"
          description="New customer orders placed by UPI, bank transfer, or online payment will appear here."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
                <tr>
                  <th className="px-4 py-2.5">Order #</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Items</th>
                  <th className="px-4 py-2.5">Payment</th>
                  <th className="px-4 py-2.5">Fulfillment</th>
                  <th className="px-4 py-2.5">Shipment / Invoice</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-frf-forest/8">
                {paged.map((o) => {
                  const items = itemsByOrder.get(o.id) ?? [];
                  const shipment = latestShipmentByOrder.get(o.id);
                  const invoice = latestInvoiceByOrder.get(o.id);
                  const attr = (o.attributionJson ?? {}) as Record<string, unknown>;
                  const submittedUtr =
                    typeof attr.manual_utr_submitted === 'string' &&
                    attr.manual_utr_submitted.length > 0
                      ? attr.manual_utr_submitted
                      : null;
                  const markedPaid = attr.manual_payment_marked_paid === true || Boolean(submittedUtr);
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
                          : 'hover:bg-frf-cream/30'
                      }
                    >
                      <td
                        className={`px-4 py-3 ${
                          needsUtrVerification ? 'border-l-4 border-l-amber-500' : ''
                        }`}
                      >
                        <Link
                          href={`/admin/orders/${o.id}`}
                          className="font-mono font-bold text-frf-forest hover:text-frf-terracotta hover:underline"
                        >
                          {o.orderNumber}
                        </Link>
                        {o.isExport && (
                          <span className="ml-1.5 rounded bg-frf-forest px-1.5 py-0.5 text-[9px] font-bold text-frf-ochre">
                            {o.destinationCountryCode}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-frf-forest/65">
                        {o.createdAt.toISOString().slice(0, 10)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-frf-forest">{o.customerName}</p>
                        <p className="font-mono text-[11px] text-frf-forest/60">
                          {o.customerPhoneE164}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-frf-forest/75">
                        {items.length} line{items.length === 1 ? '' : 's'}
                        {items[0] && (
                          <span className="block max-w-44 truncate text-frf-forest/55">
                            {items[0].quantity}× {items[0].productTitleSnapshot}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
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
                      <td className="px-4 py-3">
                        <StatusBadge status={o.fulfillmentStatus} />
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-frf-forest/70">
                        {shipment?.awbCode ? (
                          <span>
                            {shipment.courierName}: {shipment.awbCode}
                          </span>
                        ) : invoice ? (
                          <span>{invoice.documentNumber}</span>
                        ) : (
                          <span className="text-frf-forest/40">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-frf-forest">
                        {formatInrFromPaise(o.grandTotalPaise)}
                        {o.refundedTotalPaise > 0 && (
                          <span className="block text-[10px] text-rose-700">
                            -{formatInrFromPaise(o.refundedTotalPaise)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/admin/orders/${o.id}`}
                          className="inline-flex items-center gap-1 rounded-md bg-frf-forest px-2.5 py-1 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                        >
                          Manage
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <PaginationBar
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            baseHref="/admin/orders"
            extraParams={{ queue: sp.queue, q: sp.q, country: sp.country }}
          />
        </>
      )}
    </div>
  );
}
