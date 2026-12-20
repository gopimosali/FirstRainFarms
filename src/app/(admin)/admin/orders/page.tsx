import { desc } from 'drizzle-orm';
import { AdminRefundForm } from '@/components/admin/AdminRefundForm';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

const REFUNDABLE = new Set(['PAID', 'PARTIALLY_REFUNDED', 'PAID_REFUND_REQUIRED']);

export default async function AdminOrdersPage() {
  const session = await requirePermission('orders:read');
  const canRefund = session.permissions.has('orders:refund');
  const db = getDb();
  const rows = await db.select().from(schema.orders).orderBy(desc(schema.orders.createdAt)).limit(50);

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-2xl font-bold text-frf-forest">Orders &amp; Export Queue</h1>
      <div className="frf-paper-card overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-frf-cream-dark/60 text-frf-forest/75 uppercase">
            <tr>
              <th className="px-4 py-3">Order #</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Dest</th>
              <th className="px-4 py-3">Payment</th>
              <th className="px-4 py-3">Fulfillment</th>
              <th className="px-4 py-3">Claim</th>
              <th className="px-4 py-3 text-right">Total</th>
              {canRefund && <th className="px-4 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-frf-forest/10">
            {rows.map((o) => {
              const remainingRefundable = Math.max(0, o.grandTotalPaise - o.refundedTotalPaise);
              return (
                <tr key={o.id}>
                  <td className="px-4 py-3 font-mono font-bold text-frf-forest">{o.orderNumber}</td>
                  <td className="px-4 py-3">
                    {o.customerName}
                    <span className="block text-[11px] text-frf-forest/60">
                      {o.customerPhoneE164}
                    </span>
                  </td>
                  <td className="px-4 py-3">{o.destinationCountryCode}</td>
                  <td className="px-4 py-3 font-semibold">{o.paymentStatus}</td>
                  <td className="px-4 py-3">{o.fulfillmentStatus}</td>
                  <td className="px-4 py-3">{o.returnClaimStatus}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatInrFromPaise(o.grandTotalPaise)}
                    {o.refundedTotalPaise > 0 && (
                      <span className="block text-[10px] text-frf-terracotta">
                        Refunded {formatInrFromPaise(o.refundedTotalPaise)}
                      </span>
                    )}
                  </td>
                  {canRefund && (
                    <td className="px-4 py-3 text-right align-top">
                      {REFUNDABLE.has(o.paymentStatus) && remainingRefundable > 0 ? (
                        <AdminRefundForm
                          orderId={o.id}
                          orderNumber={o.orderNumber}
                          maxRefundablePaise={remainingRefundable}
                        />
                      ) : (
                        <span className="text-[11px] text-frf-forest/40">—</span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
