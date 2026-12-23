import { and, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { advanceVendorOrderStatusAction } from '@/app/(vendor)/vendor/actions';
import {
  ConsolePageHeader,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireVendorScope } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatFulfillmentMode } from '@/lib/shipping/fulfillment-labels';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function VendorOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { vendorId } = await requireVendorScope('orders:read');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [vo] = await db
    .select()
    .from(schema.vendorOrders)
    .where(and(eq(schema.vendorOrders.id, id), eq(schema.vendorOrders.vendorId, vendorId)))
    .limit(1);
  if (!vo) notFound();

  const items = await db
    .select()
    .from(schema.orderItems)
    .where(eq(schema.orderItems.vendorOrderId, vo.id));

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
            Pack items from the exact harvest batch codes listed below, then update the status:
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
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Product &amp; Variant</th>
                <th className="px-4 py-2.5">SKU</th>
                <th className="px-4 py-2.5">Harvest Batch Code</th>
                <th className="px-4 py-2.5 text-right">Qty</th>
                <th className="px-4 py-2.5 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-frf-forest">{item.productTitleSnapshot}</p>
                    <p className="text-[11px] text-frf-forest/60">{item.variantLabelSnapshot}</p>
                  </td>
                  <td className="px-4 py-3 font-mono">{item.skuSnapshot}</td>
                  <td className="px-4 py-3 font-mono font-bold text-frf-terracotta">
                    {item.batchCodeSnapshot}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold">{item.quantity}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">
                    {formatInrFromPaise(item.lineTotalPaise)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
