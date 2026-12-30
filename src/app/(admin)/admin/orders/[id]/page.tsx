import { desc, eq, inArray } from 'drizzle-orm';
import { FileText } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  AdminOrderActions,
  type OrderVendorSubOrderSummary,
  type PendingMtoItem,
} from '@/components/admin/AdminOrderActions';
import {
  ConsolePageHeader,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { suggestHarvestBatchCode } from '@/lib/checkout/made-to-order-rules';
import { getDb, schema } from '@/lib/db';
import { formatFulfillmentMode } from '@/lib/shipping/fulfillment-labels';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePermission('orders:read');
  const canVerifyPayment = session.permissions.has('payments:verify');
  const canFulfill = session.permissions.has('orders:fulfill');
  const canRefund = session.permissions.has('orders:refund');

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, id)).limit(1);
  if (!order) notFound();

  const [items, vendorOrderRows, shipments, invoices, refunds, auditEntries] = await Promise.all([
    db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
    db
      .select({
        vendorOrder: schema.vendorOrders,
        vendorName: schema.vendors.businessName,
      })
      .from(schema.vendorOrders)
      .innerJoin(schema.vendors, eq(schema.vendorOrders.vendorId, schema.vendors.id))
      .where(eq(schema.vendorOrders.orderId, order.id)),
    db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.orderId, order.id))
      .orderBy(desc(schema.shipments.createdAt)),
    db
      .select()
      .from(schema.invoicesAndCreditNotes)
      .where(eq(schema.invoicesAndCreditNotes.orderId, order.id))
      .orderBy(desc(schema.invoicesAndCreditNotes.issuedAt)),
    db
      .select()
      .from(schema.refunds)
      .where(eq(schema.refunds.orderId, order.id))
      .orderBy(desc(schema.refunds.createdAt)),
    db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.entityId, order.id))
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(20),
  ]);

  const vendorOrders = vendorOrderRows.map((r) => ({
    ...r.vendorOrder,
    vendorName: r.vendorName,
  }));
  const vendorOrderById = new Map(vendorOrders.map((vo) => [vo.id, vo]));

  const latestShipment = shipments[0] ?? null;
  const allShipmentEvents =
    shipments.length > 0
      ? await db
          .select()
          .from(schema.shipmentEvents)
          .where(
            inArray(
              schema.shipmentEvents.shipmentId,
              shipments.map((s) => s.id),
            ),
          )
          .orderBy(desc(schema.shipmentEvents.occurredAt))
      : [];
  const eventsByShipmentId = new Map<string, typeof allShipmentEvents>();
  for (const ev of allShipmentEvents) {
    const list = eventsByShipmentId.get(ev.shipmentId) ?? [];
    list.push(ev);
    eventsByShipmentId.set(ev.shipmentId, list);
  }

  const vendorSubOrderSummaries: OrderVendorSubOrderSummary[] = vendorOrders.map((vo) => ({
    id: vo.id,
    subOrderNumber: vo.subOrderNumber,
    vendorName: vo.vendorName,
    fulfillmentMode: vo.fulfillmentMode,
    fulfillmentStatus: vo.fulfillmentStatus,
    itemCount: items.filter((item) => item.vendorOrderId === vo.id).length,
  }));

  const latestInvoice = invoices[0] ?? null;
  const addr = (order.shippingAddressJson ?? {}) as Record<string, string | undefined>;
  const attr = (order.attributionJson ?? {}) as Record<string, unknown>;
  const submittedUtr =
    typeof attr.manual_utr_submitted === 'string' && attr.manual_utr_submitted.length > 0
      ? attr.manual_utr_submitted
      : null;
  const markedPaid = attr.manual_payment_marked_paid === true || Boolean(submittedUtr);
  const cancelledByAdmin = typeof attr.cancelled_by_admin_at === 'string';
  const paymentMarkedTimestampRaw =
    typeof attr.manual_payment_marked_paid_at === 'string'
      ? attr.manual_payment_marked_paid_at
      : typeof attr.manual_utr_submitted_at === 'string'
        ? attr.manual_utr_submitted_at
        : null;
  const submittedUtrAtLabel =
    paymentMarkedTimestampRaw && !Number.isNaN(Date.parse(paymentMarkedTimestampRaw))
      ? `${new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        }).format(new Date(paymentMarkedTimestampRaw))} IST`
      : null;
  const assignedDispatchMode =
    attr.shipping_dispatch_mode === 'SHIPROCKET'
      ? 'SHIPROCKET'
      : attr.shipping_dispatch_mode === 'MANUAL'
        ? 'MANUAL'
        : null;
  const shippingDistanceKm =
    typeof attr.shipping_distance_km === 'number' ? attr.shipping_distance_km : null;

  const todayIst = getTodayIstIso();
  const pendingMtoItems: PendingMtoItem[] = items
    .filter((item) => item.isMadeToOrder && !item.batchId)
    .map((item, idx) => {
      const shelfLifeDays = item.shelfLifeDaysSnapshot ?? 7;
      return {
        id: item.id,
        vendorOrderId: item.vendorOrderId,
        productTitle: item.productTitleSnapshot,
        variantLabel: item.variantLabelSnapshot,
        sku: item.skuSnapshot,
        quantity: item.quantity,
        shelfLifeDays,
        dispatchBy: item.madeToOrderDispatchBySnapshot,
        isPastDispatchBy: Boolean(
          item.madeToOrderDispatchBySnapshot && todayIst > item.madeToOrderDispatchBySnapshot,
        ),
        suggestedBatchCode: suggestHarvestBatchCode({
          sku: item.skuSnapshot,
          harvestDateIso: todayIst,
          orderNumber: order.orderNumber,
          itemIndex: idx,
        }),
        defaultHarvestDate: todayIst,
        defaultExpiryDate: addDaysIso(todayIst, shelfLifeDays),
      };
    });

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={`Order ${order.orderNumber}`}
        description={`Placed ${order.createdAt.toISOString().replace('T', ' ').slice(0, 19)} UTC · Source: ${order.source} · Destination: ${order.destinationCountryCode}`}
        backHref="/admin/orders"
        backLabel="Back to Orders"
        actions={
          <>
            <StatusBadge status={order.paymentStatus} />
            <StatusBadge status={order.fulfillmentStatus} />
            {order.returnClaimStatus !== 'NONE' && <StatusBadge status={order.returnClaimStatus} />}
            {latestInvoice && (
              <a
                href={`/api/admin/orders/${order.id}/invoice`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
              >
                <FileText className="h-3.5 w-3.5" />
                Print Statutory Invoice ({latestInvoice.documentNumber})
              </a>
            )}
          </>
        }
      />

      {/* Action Bar: Confirm Paid / Record Harvest Batch / Ship Manually / Mark Delivered / Refund / WhatsApp */}
      <AdminOrderActions
        orderId={order.id}
        orderNumber={order.orderNumber}
        customerName={order.customerName}
        customerPhoneE164={order.customerPhoneE164}
        grandTotalPaise={order.grandTotalPaise}
        walletUsedPaise={order.walletUsedPaise}
        amountDuePaise={order.amountDuePaise}
        refundedTotalPaise={order.refundedTotalPaise}
        paymentStatus={order.paymentStatus}
        fulfillmentStatus={order.fulfillmentStatus}
        submittedUtr={submittedUtr}
        manualPaymentMarkedPaid={markedPaid}
        cancelledByAdmin={cancelledByAdmin}
        submittedUtrAtLabel={submittedUtrAtLabel}
        razorpayPaymentId={order.razorpayPaymentId}
        invoiceNumber={latestInvoice?.documentNumber ?? null}
        courierName={latestShipment?.courierName ?? null}
        awbCode={latestShipment?.awbCode ?? null}
        trackingUrl={latestShipment?.trackingUrl ?? null}
        shipmentProvider={latestShipment?.provider ?? null}
        assignedDispatchMode={assignedDispatchMode}
        shippingDistanceKm={shippingDistanceKm}
        pendingMtoItems={pendingMtoItems}
        vendorOrders={vendorSubOrderSummaries}
        canVerifyPayment={canVerifyPayment}
        canFulfill={canFulfill}
        canRefund={canRefund}
      />

      <div className="grid gap-5 xl:grid-cols-3">
        {/* Left 2/3: Line Items + Pricing + Vendor Sub-Orders + Refunds */}
        <div className="space-y-5 xl:col-span-2">
          <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
            <div className="border-b border-frf-forest/10 px-4 py-3">
              <h2 className="font-heading text-sm font-bold text-frf-forest">
                Ordered Items, Tax &amp; Batch Details
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
                  <tr>
                    <th className="px-4 py-2.5">Product &amp; Variant</th>
                    <th className="px-4 py-2.5">Batch / HSN</th>
                    <th className="px-4 py-2.5 text-right">Qty</th>
                    <th className="px-4 py-2.5 text-right">Taxable</th>
                    <th className="px-4 py-2.5 text-right">GST</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-frf-forest/8">
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-frf-forest">{item.productTitleSnapshot}</p>
                        <p className="text-[11px] text-frf-forest/65">
                          {item.variantLabelSnapshot} · <span className="font-mono">{item.skuSnapshot}</span> ·{' '}
                          {item.vendorNameSnapshot}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        {item.batchCodeSnapshot ? (
                          <Link
                            href={`/batch/${item.batchCodeSnapshot}`}
                            target="_blank"
                            className="font-semibold text-frf-terracotta hover:underline"
                          >
                            {item.batchCodeSnapshot}
                          </Link>
                        ) : (
                          <span className="font-semibold text-frf-terracotta">
                            Awaiting harvest
                          </span>
                        )}
                        <span className="block text-[10px] text-frf-forest/60">
                          HSN {item.hsnCode} · {(item.gstRateBps / 100).toFixed(0)}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold">{item.quantity}</td>
                      <td className="px-4 py-3 text-right font-mono">
                        {formatInrFromPaise(item.taxableValuePaise)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[11px]">
                        {formatInrFromPaise(item.gstAmountPaise)}
                        <span className="block text-[10px] text-frf-forest/55">
                          {item.igstPaise > 0
                            ? `IGST ${formatInrFromPaise(item.igstPaise)}`
                            : `C+S ${formatInrFromPaise(item.cgstPaise)}+${formatInrFromPaise(item.sgstPaise)}`}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-frf-forest">
                        {formatInrFromPaise(item.lineTotalPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pricing Breakdown Footer */}
            <div className="border-t border-frf-forest/10 bg-frf-cream/35 px-4 py-3 text-xs">
              <div className="ml-auto max-w-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-frf-forest/70">Subtotal</span>
                  <span className="font-mono">{formatInrFromPaise(order.subtotalPaise)}</span>
                </div>
                {order.discountPaise > 0 && (
                  <div className="flex justify-between text-emerald-800">
                    <span>Discount ({order.couponCodeSnapshot ?? 'Promo'})</span>
                    <span className="font-mono">-{formatInrFromPaise(order.discountPaise)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-frf-forest/70">Shipping (incl. GST)</span>
                  <span className="font-mono">
                    {order.shippingFeePaise > 0
                      ? formatInrFromPaise(order.shippingFeePaise)
                      : 'Free'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-frf-forest/70">Total GST Included</span>
                  <span className="font-mono">{formatInrFromPaise(order.taxTotalPaise)}</span>
                </div>
                {order.walletUsedPaise > 0 && (
                  <div className="flex justify-between text-frf-terracotta">
                    <span>Wallet Redeemed</span>
                    <span className="font-mono">-{formatInrFromPaise(order.walletUsedPaise)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-frf-forest/15 pt-1.5 text-sm font-bold text-frf-forest">
                  <span>Grand Total</span>
                  <span className="font-mono">{formatInrFromPaise(order.grandTotalPaise)}</span>
                </div>
                {order.refundedTotalPaise > 0 && (
                  <div className="flex justify-between font-semibold text-rose-700">
                    <span>Total Refunded</span>
                    <span className="font-mono">-{formatInrFromPaise(order.refundedTotalPaise)}</span>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Vendor Sub-Orders & Refunds */}
          <section className="rounded-xl border border-frf-forest/12 bg-white p-4 shadow-2xs">
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Vendor Sub-Orders ({vendorOrders.length})
            </h2>
            <div className="mt-3 divide-y divide-frf-forest/8 text-xs">
              {vendorOrders.map((vo) => (
                <div key={vo.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-mono font-bold text-frf-forest">
                      {vo.subOrderNumber}{' '}
                      <span className="font-sans text-xs font-medium text-frf-forest/75">
                        · {vo.vendorName}
                      </span>
                    </p>
                    <p className="text-[11px] text-frf-forest/65">
                      {formatFulfillmentMode(vo.fulfillmentMode)} · Commission{' '}
                      {(vo.commissionBps / 100).toFixed(1)}% · Net
                      Payable: <strong>{formatInrFromPaise(vo.netPayablePaise)}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={vo.paymentStatus} />
                    <StatusBadge status={vo.fulfillmentStatus} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {refunds.length > 0 && (
            <section className="rounded-xl border border-frf-forest/12 bg-white p-4 shadow-2xs">
              <h2 className="font-heading text-sm font-bold text-frf-forest">
                Refund History ({refunds.length})
              </h2>
              <div className="mt-2 divide-y divide-frf-forest/8 text-xs">
                {refunds.map((r) => (
                  <div key={r.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="font-semibold text-frf-forest">{r.reason}</p>
                      <p className="font-mono text-[11px] text-frf-forest/60">
                        Gateway: {formatInrFromPaise(r.razorpayAmountPaise)} · Wallet:{' '}
                        {formatInrFromPaise(r.walletAmountPaise)}
                      </p>
                    </div>
                    <StatusBadge status={r.status} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right 1/3: Customer, Address, Shipment Timeline & Audit Log */}
        <div className="space-y-5">
          <section className="rounded-xl border border-frf-forest/12 bg-white p-4 text-xs shadow-2xs">
            <h2 className="font-heading text-sm font-bold text-frf-forest">Customer &amp; Shipping</h2>
            <dl className="mt-3 space-y-2">
              <div>
                <dt className="text-[11px] text-frf-forest/55">Recipient</dt>
                <dd className="font-semibold text-frf-forest">{order.customerName}</dd>
                <dd className="font-mono text-frf-forest/75">{order.customerPhoneE164}</dd>
                {order.customerEmail && (
                  <dd className="text-frf-forest/75">{order.customerEmail}</dd>
                )}
              </div>
              <div>
                <dt className="text-[11px] text-frf-forest/55">Shipping Address</dt>
                <dd className="text-frf-forest/85">
                  {[addr.line1, addr.line2, addr.city, addr.state, addr.pincode, addr.country_code]
                    .filter(Boolean)
                    .join(', ')}
                </dd>
              </div>
              {order.isGift && (
                <div className="rounded-lg bg-frf-cream/60 p-2.5">
                  <dt className="text-[10px] font-bold uppercase text-frf-terracotta">Gift Note</dt>
                  <dd className="mt-0.5 text-frf-forest">{order.giftMessage ?? 'Gift order'}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="rounded-xl border border-frf-forest/12 bg-white p-4 text-xs shadow-2xs">
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Shipment &amp; Tracking{shipments.length > 1 ? ` (${shipments.length} Parcels)` : ''}
            </h2>
            {shipments.length > 0 ? (
              <div className="mt-3 space-y-4 divide-y divide-frf-forest/10">
                {shipments.map((shipment) => {
                  const vo = shipment.vendorOrderId
                    ? vendorOrderById.get(shipment.vendorOrderId)
                    : null;
                  const shipEvents = eventsByShipmentId.get(shipment.id) ?? [];
                  return (
                    <div key={shipment.id} className="space-y-2 pt-3 first:pt-0">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-frf-forest">
                            {shipment.courierName ?? shipment.provider}
                          </span>
                          <span className="block text-[10px] font-medium text-frf-forest/60">
                            {vo
                              ? `${vo.subOrderNumber} · ${vo.vendorName}`
                              : vendorOrders.length > 1
                                ? 'Hub Consolidated (All Producers)'
                                : shipment.originType === 'VENDOR'
                                  ? 'Vendor Direct'
                                  : 'Hub Dispatch'}
                          </span>
                        </div>
                        <StatusBadge status={shipment.status} />
                      </div>
                      <p className="font-mono text-[11px] text-frf-forest/75">
                        Tracking #: <strong>{shipment.awbCode ?? 'Pending'}</strong> · Weight:{' '}
                        {shipment.deadWeightGrams}g
                      </p>
                      {shipment.trackingUrl && (
                        <a
                          href={shipment.trackingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-xs font-semibold text-frf-terracotta underline"
                        >
                          Open Courier Tracking ↗
                        </a>
                      )}
                      {shipEvents.length > 0 && (
                        <ul className="mt-2 space-y-1.5 border-t border-frf-forest/10 pt-2">
                          {shipEvents.map((ev) => (
                            <li key={ev.id} className="text-[11px] text-frf-forest/75">
                              <strong className="font-mono">{ev.status}</strong> ·{' '}
                              {ev.location ?? 'Transit'} (
                              {ev.occurredAt.toISOString().slice(0, 16).replace('T', ' ')})
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 text-frf-forest/60">
                Not dispatched yet. Use <strong>Assign Delivery / Ship</strong> above once packed.
              </p>
            )}
          </section>

          <section className="rounded-xl border border-frf-forest/12 bg-white p-4 text-xs shadow-2xs">
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Order Audit Timeline
            </h2>
            {auditEntries.length === 0 ? (
              <p className="mt-3 text-frf-forest/60">No admin mutations recorded yet.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {auditEntries.map((log) => (
                  <li key={log.id} className="border-l-2 border-frf-forest/20 pl-2.5 text-[11px]">
                    <p className="font-semibold text-frf-forest">{log.action}</p>
                    <p className="font-mono text-[10px] text-frf-forest/55">
                      {log.createdAt.toISOString().replace('T', ' ').slice(0, 19)} UTC
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
