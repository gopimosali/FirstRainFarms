import { eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { resolveClaimAction } from '@/app/(admin)/admin/sales-actions';
import {
  ConsolePageHeader,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireAnyPermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function AdminReturnDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAnyPermission(['orders:read', 'claims:resolve']);
  const canResolve = session.permissions.has('claims:resolve');

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [row] = await db
    .select({
      claim: schema.claims,
      order: schema.orders,
    })
    .from(schema.claims)
    .innerJoin(schema.orders, eq(schema.claims.orderId, schema.orders.id))
    .where(eq(schema.claims.id, id))
    .limit(1);

  if (!row) notFound();

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={`Claim for ${row.order.orderNumber}`}
        description={`Reason: ${row.claim.reason.replace(/_/g, ' ')} · Customer: ${row.order.customerName} (${row.order.customerPhoneE164})`}
        backHref="/admin/returns"
        backLabel="Back to Returns & Claims"
        actions={
          <>
            <StatusBadge status={row.claim.status} />
            <Link
              href={`/admin/orders/${row.order.id}`}
              className="inline-flex h-9 items-center rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
            >
              View Order {row.order.orderNumber} →
            </Link>
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs">
          <h2 className="font-heading text-sm font-bold text-frf-forest">Claim Summary</h2>
          <dl className="mt-3 space-y-2.5">
            <div>
              <dt className="text-[11px] text-frf-forest/55">Customer Description</dt>
              <dd className="mt-0.5 text-frf-forest/90">
                {row.claim.description ?? 'No additional description provided.'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-frf-forest/55">Order Total</dt>
              <dd className="font-mono font-bold text-frf-forest">
                {formatInrFromPaise(row.order.grandTotalPaise)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-frf-forest/55">Photo Evidence Keys</dt>
              <dd className="font-mono text-[11px] text-frf-forest/70">
                {row.claim.photoR2KeysJson.length > 0
                  ? row.claim.photoR2KeysJson.join(', ')
                  : 'No photo keys attached'}
              </dd>
            </div>
          </dl>
        </section>

        {canResolve && (
          <form
            action={resolveClaimAction}
            className="space-y-4 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs"
          >
            <input type="hidden" name="claim_id" value={row.claim.id} />
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Resolution Decision (Audit Logged)
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-frf-forest">Next Status *</label>
                <select
                  name="status"
                  defaultValue={row.claim.status}
                  className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
                >
                  <option value="UNDER_REVIEW">Under Review</option>
                  <option value="APPROVED_WALLET">Approve — Credit First Rain Wallet</option>
                  <option value="APPROVED_REPLACEMENT">Approve — Free Replacement</option>
                  <option value="APPROVED_REFUND">Approve — Gateway Refund</option>
                  <option value="REJECTED">Reject Claim</option>
                  <option value="CLOSED">Close Claim</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-frf-forest">Fault Attribution</label>
                <select
                  name="fault_party"
                  defaultValue={row.claim.faultParty ?? ''}
                  className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
                >
                  <option value="">Unassigned</option>
                  <option value="COURIER">Courier Transit Damage</option>
                  <option value="VENDOR">Village Producer Packing / Quality</option>
                  <option value="HUB">Dispatch Hub Packing</option>
                  <option value="CUSTOMER">Customer</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-frf-forest">
                  Credit / Refund Amount (₹)
                </label>
                <input
                  name="refund_amount_rupees"
                  type="number"
                  min={0}
                  step="1"
                  defaultValue={
                    row.claim.refundAmountPaise ? Math.round(row.claim.refundAmountPaise / 100) : 0
                  }
                  className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-frf-forest">
                  Resolution Note *
                </label>
                <textarea
                  name="resolution_note"
                  required
                  rows={3}
                  defaultValue={row.claim.resolutionNote ?? ''}
                  placeholder="Document findings and customer resolution..."
                  className="w-full rounded-lg border border-frf-forest/20 p-2.5"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
              >
                Save Resolution
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
