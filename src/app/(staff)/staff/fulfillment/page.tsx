import { desc, sql } from 'drizzle-orm';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  EmptyState,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function StaffFulfillmentQueuePage() {
  await requirePermission('orders:fulfill');
  const db = getDb();

  const orders = await db
    .select()
    .from(schema.orders)
    .where(
      sql`${schema.orders.paymentStatus} = 'PENDING' OR (${schema.orders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED') AND ${schema.orders.fulfillmentStatus} IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP','SHIPPED'))`,
    )
    .orderBy(desc(schema.orders.createdAt))
    .limit(80);

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="Order Fulfillment Operations Queue"
        description="Active orders awaiting UPI confirmation, packing, courier dispatch AWB, or delivery confirmation."
      />

      {orders.length === 0 ? (
        <EmptyState
          title="Fulfillment queue is empty"
          description="No active orders require packing or dispatch right now."
          actionHref="/admin/orders"
          actionLabel="View All Orders"
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Order #</th>
                <th className="px-4 py-2.5">Customer</th>
                <th className="px-4 py-2.5">Country</th>
                <th className="px-4 py-2.5">Payment</th>
                <th className="px-4 py-2.5">Fulfillment</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5 text-right">Work Order</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-frf-cream/30">
                  <td className="px-4 py-3 font-mono font-bold text-frf-forest">{o.orderNumber}</td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-frf-forest">{o.customerName}</p>
                    <p className="font-mono text-[11px] text-frf-forest/60">{o.customerPhoneE164}</p>
                  </td>
                  <td className="px-4 py-3 font-mono">{o.destinationCountryCode}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={o.paymentStatus} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={o.fulfillmentStatus} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold">
                    {formatInrFromPaise(o.grandTotalPaise)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/admin/orders/${o.id}`}
                      className="inline-flex items-center gap-1 rounded-md bg-frf-forest px-2.5 py-1 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                    >
                      Open
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
