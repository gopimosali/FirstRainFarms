import { desc, inArray } from 'drizzle-orm';
import Link from 'next/link';
import { AdminOrderActions } from '@/components/admin/AdminOrderActions';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

type QueueKey = 'all' | 'pending_payment' | 'to_ship' | 'shipped' | 'delivered';

const READY_TO_SHIP_STATES = new Set([
  'UNFULFILLED',
  'BATCHED_FOR_EXPORT',
  'PACKING',
  'READY_TO_SHIP',
]);

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ queue?: string }>;
}) {
  const session = await requirePermission('orders:read');
  const canFulfill = session.permissions.has('orders:fulfill');
  const canRefund = session.permissions.has('orders:refund');
  const sp = await searchParams;
  const activeQueue: QueueKey =
    sp.queue === 'pending_payment' ||
    sp.queue === 'to_ship' ||
    sp.queue === 'shipped' ||
    sp.queue === 'delivered'
      ? sp.queue
      : 'all';

  const db = getDb();
  const rows = await db.select().from(schema.orders).orderBy(desc(schema.orders.createdAt)).limit(100);
  const orderIds = rows.map((r) => r.id);

  const [allItems, allShipments, allInvoices] =
    orderIds.length > 0
      ? await Promise.all([
          db
            .select()
            .from(schema.orderItems)
            .where(inArray(schema.orderItems.orderId, orderIds)),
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
    if (!latestShipmentByOrder.has(sh.orderId)) {
      latestShipmentByOrder.set(sh.orderId, sh);
    }
  }

  const latestInvoiceByOrder = new Map<string, (typeof allInvoices)[number]>();
  for (const inv of allInvoices) {
    if (!latestInvoiceByOrder.has(inv.orderId)) {
      latestInvoiceByOrder.set(inv.orderId, inv);
    }
  }

  const counts = {
    all: rows.length,
    pending_payment: rows.filter((o) => o.paymentStatus === 'PENDING').length,
    to_ship: rows.filter(
      (o) =>
        (o.paymentStatus === 'PAID' || o.paymentStatus === 'PARTIALLY_REFUNDED') &&
        READY_TO_SHIP_STATES.has(o.fulfillmentStatus),
    ).length,
    shipped: rows.filter((o) => o.fulfillmentStatus === 'SHIPPED').length,
    delivered: rows.filter((o) => o.fulfillmentStatus === 'DELIVERED').length,
  };

  const filtered = rows.filter((o) => {
    if (activeQueue === 'pending_payment') return o.paymentStatus === 'PENDING';
    if (activeQueue === 'to_ship') {
      return (
        (o.paymentStatus === 'PAID' || o.paymentStatus === 'PARTIALLY_REFUNDED') &&
        READY_TO_SHIP_STATES.has(o.fulfillmentStatus)
      );
    }
    if (activeQueue === 'shipped') return o.fulfillmentStatus === 'SHIPPED';
    if (activeQueue === 'delivered') return o.fulfillmentStatus === 'DELIVERED';
    return true;
  });

  const tabs: Array<{ key: QueueKey; label: string; count: number }> = [
    { key: 'pending_payment', label: 'Pending Payment', count: counts.pending_payment },
    { key: 'to_ship', label: 'Ready to Ship', count: counts.to_ship },
    { key: 'shipped', label: 'Shipped', count: counts.shipped },
    { key: 'delivered', label: 'Delivered', count: counts.delivered },
    { key: 'all', label: 'All Orders', count: counts.all },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-frf-forest">
            Orders &amp; Fulfillment Queue
          </h1>
          <p className="mt-1 text-sm text-frf-forest/70">
            Verify manual UPI / bank UTRs, print statutory GST invoices, enter courier AWBs, and
            send 1-click WhatsApp customer updates.
          </p>
        </div>
        <Link
          href="/admin/settings"
          className="rounded-full border border-frf-forest/20 bg-white px-4 py-2 text-xs font-semibold text-frf-forest hover:border-frf-forest"
        >
          Edit UPI / Bank Details →
        </Link>
      </div>

      {/* Queue Filter Tabs (snake_case URL param ?queue=...) */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const isActive = activeQueue === tab.key;
          return (
            <Link
              key={tab.key}
              href={tab.key === 'all' ? '/admin/orders' : `/admin/orders?queue=${tab.key}`}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                isActive
                  ? 'bg-frf-forest text-frf-cream'
                  : 'border border-frf-forest/15 bg-white text-frf-forest hover:border-frf-forest/40'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
                  isActive ? 'bg-white/20 text-white' : 'bg-frf-cream text-frf-forest'
                }`}
              >
                {tab.count}
              </span>
            </Link>
          );
        })}
      </div>

      {/* Orders List */}
      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="frf-paper-card rounded-2xl p-10 text-center text-sm text-frf-forest/65">
            No orders in this queue right now.
          </div>
        ) : (
          filtered.map((o) => {
            const attr = (o.attributionJson ?? {}) as Record<string, unknown>;
            const submittedUtr =
              typeof attr.manual_utr_submitted === 'string' ? attr.manual_utr_submitted : null;
            const addr = (o.shippingAddressJson ?? {}) as Record<string, string | undefined>;
            const items = itemsByOrder.get(o.id) ?? [];
            const shipment = latestShipmentByOrder.get(o.id) ?? null;
            const invoice = latestInvoiceByOrder.get(o.id) ?? null;

            return (
              <div
                key={o.id}
                className="frf-paper-card rounded-2xl border border-frf-forest/15 bg-white p-5 shadow-2xs"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  {/* Left: Order Metadata & Packing Items */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-frf-forest">
                        {o.orderNumber}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          o.paymentStatus === 'PAID'
                            ? 'bg-frf-sage/15 text-frf-forest'
                            : o.paymentStatus === 'PENDING'
                              ? 'bg-frf-ochre/25 text-frf-forest'
                              : 'bg-frf-terracotta/15 text-frf-terracotta'
                        }`}
                      >
                        {o.paymentStatus}
                      </span>
                      <span className="rounded-full bg-frf-cream px-2.5 py-0.5 text-[11px] font-semibold text-frf-forest">
                        {o.fulfillmentStatus}
                      </span>
                      {o.isExport && (
                        <span className="rounded-full bg-frf-forest px-2.5 py-0.5 text-[11px] font-semibold text-frf-ochre">
                          EXPORT · {o.destinationCountryCode}
                        </span>
                      )}
                      <span className="text-[11px] text-frf-forest/55">
                        {o.createdAt.toISOString().slice(0, 16).replace('T', ' ')} UTC
                      </span>
                    </div>

                    <div className="text-xs text-frf-forest/85">
                      <span className="font-semibold text-frf-forest">{o.customerName}</span> ·{' '}
                      <span className="font-mono">{o.customerPhoneE164}</span>
                      {addr.city && (
                        <span>
                          {' '}
                          · {addr.line1 ? `${addr.line1}, ` : ''}
                          {addr.city}, {addr.state} {addr.pincode}
                        </span>
                      )}
                    </div>

                    {/* Submitted UTR or Verified Payment Ref */}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {submittedUtr && o.paymentStatus === 'PENDING' && (
                        <span className="rounded-lg border border-frf-ochre/50 bg-frf-ochre/15 px-2.5 py-1 font-mono text-[11px] font-bold text-frf-forest">
                          Customer UTR Submitted: {submittedUtr}
                        </span>
                      )}
                      {o.razorpayPaymentId && (
                        <span className="rounded-lg bg-frf-cream px-2.5 py-1 font-mono text-[11px] text-frf-forest/80">
                          Ref: {o.razorpayPaymentId}
                        </span>
                      )}
                      {invoice && (
                        <span className="rounded-lg bg-frf-sage/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-frf-forest">
                          Invoice: {invoice.documentNumber}
                        </span>
                      )}
                      {shipment?.awbCode && (
                        <span className="rounded-lg bg-frf-cream px-2.5 py-1 font-mono text-[11px] text-frf-forest">
                          {shipment.courierName}: {shipment.awbCode}
                        </span>
                      )}
                    </div>

                    {/* Packing List (immutable order_items snapshots) */}
                    {items.length > 0 && (
                      <div className="rounded-xl bg-frf-cream/55 px-3 py-2 text-[11px] text-frf-forest/85">
                        <p className="mb-1 font-bold uppercase tracking-wider text-frf-forest/60">
                          Packing List
                        </p>
                        <ul className="space-y-0.5">
                          {items.map((item) => (
                            <li key={item.id}>
                              <strong>{item.quantity} ×</strong> {item.productTitleSnapshot} (
                              {item.variantLabelSnapshot}) ·{' '}
                              <span className="font-mono text-frf-terracotta">
                                Batch {item.batchCodeSnapshot}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Right: Total + Guarded Interactive Actions */}
                  <div className="flex shrink-0 flex-col items-start gap-2.5 lg:items-end">
                    <div className="lg:text-right">
                      <p className="font-heading text-lg font-bold tabular-nums text-frf-forest">
                        {formatInrFromPaise(o.grandTotalPaise)}
                      </p>
                      <p className="text-[11px] text-frf-forest/60">
                        Due: {formatInrFromPaise(o.amountDuePaise)}
                        {o.walletUsedPaise > 0
                          ? ` · Wallet: ${formatInrFromPaise(o.walletUsedPaise)}`
                          : ''}
                        {o.refundedTotalPaise > 0
                          ? ` · Refunded: ${formatInrFromPaise(o.refundedTotalPaise)}`
                          : ''}
                      </p>
                    </div>

                    <AdminOrderActions
                      orderId={o.id}
                      orderNumber={o.orderNumber}
                      customerName={o.customerName}
                      customerPhoneE164={o.customerPhoneE164}
                      grandTotalPaise={o.grandTotalPaise}
                      refundedTotalPaise={o.refundedTotalPaise}
                      paymentStatus={o.paymentStatus}
                      fulfillmentStatus={o.fulfillmentStatus}
                      submittedUtr={submittedUtr}
                      invoiceNumber={invoice?.documentNumber ?? null}
                      courierName={shipment?.courierName ?? null}
                      awbCode={shipment?.awbCode ?? null}
                      trackingUrl={shipment?.trackingUrl ?? null}
                      canFulfill={canFulfill}
                      canRefund={canRefund}
                    />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
