import { desc, eq } from 'drizzle-orm';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  EmptyState,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireAnyPermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function AdminReturnsPage() {
  await requireAnyPermission(['orders:read', 'claims:resolve']);
  const db = getDb();

  const claims = await db
    .select({
      claim: schema.claims,
      orderNumber: schema.orders.orderNumber,
      customerName: schema.orders.customerName,
      customerPhone: schema.orders.customerPhoneE164,
    })
    .from(schema.claims)
    .innerJoin(schema.orders, eq(schema.claims.orderId, schema.orders.id))
    .orderBy(desc(schema.claims.createdAt))
    .limit(100);

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="Returns & Breakage Claims"
        description="Review 24-hour damage, freshness, leakage, and wrong-item claims (depending on product) with fault attribution and wallet/replacement/refund resolutions."
      />

      {claims.length === 0 ? (
        <EmptyState
          title="Zero open returns or breakage claims"
          description="Customer damage and freshness claims appear here with photo evidence for 24-hour resolution."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Order #</th>
                <th className="px-4 py-2.5">Customer</th>
                <th className="px-4 py-2.5">Reason</th>
                <th className="px-4 py-2.5">Fault</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {claims.map(({ claim, orderNumber, customerName, customerPhone }) => (
                <tr key={claim.id} className="hover:bg-frf-cream/30">
                  <td className="px-4 py-3 font-mono font-bold text-frf-forest">{orderNumber}</td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-frf-forest">{customerName}</p>
                    <p className="font-mono text-[11px] text-frf-forest/60">{customerPhone}</p>
                  </td>
                  <td className="px-4 py-3 font-semibold">{claim.reason.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3 text-frf-forest/70">{claim.faultParty ?? 'Unassigned'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={claim.status} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono">
                    {claim.refundAmountPaise ? formatInrFromPaise(claim.refundAmountPaise) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/admin/returns/${claim.id}`}
                      className="inline-flex items-center gap-1 rounded-md bg-frf-forest px-2.5 py-1 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                    >
                      Inspect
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
