import { and, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { advanceVendorOrderStatusAction } from '@/app/(vendor)/vendor/actions';
import { logMadeToOrderHarvestBatchAction } from '@/app/(vendor)/vendor/actions';
import {
  ConsolePageHeader,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireVendorScope } from '@/lib/auth/guards';
import { suggestHarvestBatchCode } from '@/lib/checkout/made-to-order-rules';
import { getDb, schema } from '@/lib/db';
import { formatFulfillmentMode } from '@/lib/shipping/fulfillment-labels';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function VendorOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { session, vendorId } = await requireVendorScope('orders:read');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [vo] = await db
    .select()
    .from(schema.vendorOrders)
    .where(and(eq(schema.vendorOrders.id, id), eq(schema.vendorOrders.vendorId, vendorId)))
    .limit(1);
  if (!vo) notFound();

  const [items, order] = await Promise.all([
    db.select().from(schema.orderItems).where(eq(schema.orderItems.vendorOrderId, vo.id)),
    session.permissions.has('orders:fulfill')
      ? db
          .select({
            orderNumber: schema.orders.orderNumber,
            customerName: schema.orders.customerName,
            customerPhoneE164: schema.orders.customerPhoneE164,
          })
          .from(schema.orders)
          .where(eq(schema.orders.id, vo.orderId))
          .then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
  ]);
  const todayIso = getTodayIstIso();

  const canAdvance =
    vo.paymentStatus === 'PAID' &&
    (vo.fulfillmentStatus === 'UNFULFILLED' ||
      vo.fulfillmentStatus === 'BATCHED_FOR_EXPORT' ||
      vo.fulfillmentStatus === 'PACKING');

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={`Sub-Order ${vo.subOrderNumber}`}
        description={`${formatFulfillmentMode(vo.fulfillmentMode)} · Created ${vo.createdAt.toISOString().slice(0, 10)}`}
        backHref="/vendor/orders"
        backLabel="Back to My Orders"
        actions={
          <>
            <StatusBadge status={vo.paymentStatus} />
            <StatusBadge status={vo.fulfillmentStatus} />
          </>
        }
      />

      {canAdvance && (
        <form
          action={advanceVendorOrderStatusAction}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-frf-forest/15 bg-white p-4 text-xs shadow-2xs"
        >
          <input type="hidden" name="vendor_order_id" value={vo.id} />
          <p className="font-semibold text-frf-forest">
            Record any made-to-order harvest batches below before packing or dispatch.
          </p>
          <div className="flex gap-2">
            {vo.fulfillmentStatus !== 'PACKING' && (
              <button
                type="submit"
                name="next_status"
                value="PACKING"
                className="h-9 rounded-lg border border-frf-forest/25 bg-white px-4 font-semibold text-frf-forest hover:bg-frf-cream"
              >
                Start Packing
              </button>
            )}
            <button
              type="submit"
              name="next_status"
              value="READY_TO_SHIP"
              className="h-9 rounded-lg bg-frf-forest px-4 font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              Mark Ready to Ship
            </button>
          </div>
        </form>
      )}

      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">Packing List</h2>
        </div>
        <div className="space-y-3 p-3 sm:p-4">
          {items.map((item, idx) => {
            const needsHarvest = item.isMadeToOrder && !item.batchId;
            const suggestedBatch = suggestHarvestBatchCode({
              sku: item.skuSnapshot,
              harvestDateIso: todayIso,
              orderNumber: order?.orderNumber ?? vo.subOrderNumber,
              itemIndex: idx,
            });
            const isPastDispatchBy =
              Boolean(item.madeToOrderDispatchBySnapshot) &&
              todayIso > item.madeToOrderDispatchBySnapshot!;
            const contactPhone = order?.customerPhoneE164.replace(/\D/g, '');
            const contactText = encodeURIComponent(
              `Hello ${order?.customerName ?? 'there'}, your fresh farm order ${order?.orderNumber ?? ''} is made after payment. Would you prefer a later dispatch or cancellation and refund? Please reply with your choice.`,
            );
            const customerContactHref =
              contactPhone && order
                ? `https://wa.me/${contactPhone}?text=${contactText}`
                : null;

            return (
              <article
                key={item.id}
                className="rounded-xl border border-frf-forest/12 bg-white p-4 shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-frf-forest">{item.productTitleSnapshot}</p>
                    <p className="mt-0.5 text-xs text-frf-forest/65">
                      {item.variantLabelSnapshot} · <span className="font-mono">{item.skuSnapshot}</span>
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="font-mono font-bold text-frf-forest">Qty {item.quantity}</p>
                    <p className="mt-0.5 font-semibold text-frf-forest">
                      {formatInrFromPaise(item.lineTotalPaise)}
                    </p>
                  </div>
                </div>

                {needsHarvest ? (
                  <div className="mt-3 rounded-xl border border-frf-terracotta/20 bg-frf-cream/55 p-3">
                    <p className="text-xs font-bold text-frf-terracotta">
                      Paid · awaiting harvest batch
                    </p>
                    <p className="mt-1 text-xs text-frf-forest/75">
                      Dispatch by {item.madeToOrderDispatchBySnapshot}. Record the actual harvest
                      code and dates before marking this order ready to ship.
                    </p>
                    {customerContactHref && session.permissions.has('orders:fulfill') && (
                      <a
                        href={customerContactHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex min-h-11 items-center rounded-lg border border-frf-terracotta/30 bg-white px-3 text-xs font-semibold text-frf-terracotta"
                      >
                        Contact customer about delay or cancellation
                      </a>
                    )}
                    {vo.paymentStatus === 'PAID' && (
                      <form action={logMadeToOrderHarvestBatchAction} className="mt-3 grid gap-3 sm:grid-cols-2">
                        <input type="hidden" name="vendor_order_id" value={vo.id} />
                        <input type="hidden" name="order_item_id" value={item.id} />
                        <label className="text-xs font-semibold text-frf-forest">
                          Actual batch code
                          <input
                            name="batch_code"
                            required
                            maxLength={60}
                            pattern="[A-Za-z0-9._-]+"
                            defaultValue={suggestedBatch}
                            className="mt-1 h-11 w-full rounded-lg border border-frf-forest/20 bg-white px-3 font-mono"
                          />
                        </label>
                        <label className="text-xs font-semibold text-frf-forest">
                          Harvest date
                          <input
                            type="date"
                            name="harvest_date"
                            required
                            defaultValue={todayIso}
                            className="mt-1 h-11 w-full rounded-lg border border-frf-forest/20 bg-white px-3"
                          />
                        </label>
                        <label className="text-xs font-semibold text-frf-forest">
                          Best-before date
                          <input
                            type="date"
                            name="expiry_date"
                            required
                            defaultValue={addDaysIso(todayIso, item.shelfLifeDaysSnapshot ?? 7)}
                            className="mt-1 h-11 w-full rounded-lg border border-frf-forest/20 bg-white px-3"
                          />
                        </label>
                        {isPastDispatchBy && (
                          <label className="flex min-h-11 items-center gap-2 text-xs font-medium text-frf-terracotta sm:col-span-2">
                            <input
                              type="checkbox"
                              name="customer_delay_approved"
                              required
                              className="h-4 w-4 accent-frf-forest"
                            />
                            Customer approved a later dispatch after being contacted.
                          </label>
                        )}
                        <button
                          type="submit"
                          className="min-h-11 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta sm:col-span-2"
                        >
                          Log Harvest Batch
                        </button>
                      </form>
                    )}
                    <p className="mt-2 text-[11px] text-frf-forest/65">
                      If the customer chooses cancellation, stop fulfillment and ask First Rain
                      support to process the refund.
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 border-t border-frf-forest/10 pt-3 text-xs">
                    <span className="font-semibold text-frf-forest/65">Harvest batch: </span>
                    {item.batchCodeSnapshot ? (
                      <a
                        href={`/batch/${item.batchCodeSnapshot}`}
                        className="font-mono font-bold text-frf-terracotta underline"
                      >
                        {item.batchCodeSnapshot}
                      </a>
                    ) : (
                      <span className="text-frf-forest/60">Not applicable</span>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between border-t border-frf-forest/10 bg-frf-cream/35 px-4 py-3 text-xs">
          <span>
            Commission ({(vo.commissionBps / 100).toFixed(1)}%):{' '}
            <strong className="font-mono">{formatInrFromPaise(vo.commissionPaise)}</strong>
          </span>
          <span className="text-sm font-bold text-frf-forest">
            Net Payable: <span className="font-mono">{formatInrFromPaise(vo.netPayablePaise)}</span>
          </span>
        </div>
      </section>
    </div>
  );
}
