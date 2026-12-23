import { desc, eq } from 'drizzle-orm';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  EmptyState,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireVendorScope } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatFulfillmentMode } from '@/lib/shipping/fulfillment-labels';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function VendorOrdersPage() {
  const { vendorId } = await requireVendorScope('orders:read');
  const db = getDb();

  const rows = await db
    .select()
    .from(schema.vendorOrders)
    .where(eq(schema.vendorOrders.vendorId, vendorId))
    .orderBy(desc(schema.vendorOrders.createdAt))
    .limit(100);

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="My Sub-Orders"
        description="View orders assigned to your village, inspect batch packing slips, and mark shipments ready for pickup."
      />

      {rows.length === 0 ? (
        <EmptyState
          title="No orders yet"
          description="Paid customer orders containing your products will appear here automatically."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Sub-Order #</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Packing &amp; Shipping</th>
                <th className="px-4 py-2.5">Payment</th>
                <th className="px-4 py-2.5">Fulfillment</th>
                <th className="px-4 py-2.5 text-right">Net Payable</th>
                <th className="px-4 py-2.5 text-right">Pack</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {rows.map((vo) => (
                <tr key={vo.id} className="hover:bg-frf-cream/30">
                  <td className="px-4 py-3 font-mono font-bold text-frf-forest">
                    <Link href={`/vendor/orders/${vo.id}`} className="hover:text-frf-terracotta hover:underline">
                      {vo.subOrderNumber}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px]">
                    {vo.createdAt.toISOString().slice(0, 10)}
                  </td>
                  <td className="px-4 py-3 text-[11px]">
                    {formatFulfillmentMode(vo.fulfillmentMode)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={vo.paymentStatus} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={vo.fulfillmentStatus} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-frf-forest">
                    {formatInrFromPaise(vo.netPayablePaise)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/vendor/orders/${vo.id}`}
                      className="inline-flex items-center gap-1 rounded-md bg-frf-forest px-2.5 py-1 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                    >
                      Details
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
