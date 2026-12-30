import { desc, eq } from 'drizzle-orm';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import {
  moderateReviewAction,
  togglePromotionAction,
} from '@/app/(admin)/admin/marketing-actions';
import {
  ConsolePageHeader,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireAnyPermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function AdminMarketingPage() {
  const session = await requireAnyPermission(['promotions:manage', 'reviews:moderate']);
  const canManagePromos = session.permissions.has('promotions:manage');
  const canModerateReviews = session.permissions.has('reviews:moderate');
  const db = getDb();

  const [promos, reviews] = await Promise.all([
    db.select().from(schema.promotions).orderBy(desc(schema.promotions.createdAt)).limit(50),
    db
      .select({
        review: schema.productReviews,
        productTitle: schema.products.title,
      })
      .from(schema.productReviews)
      .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
      .orderBy(desc(schema.productReviews.createdAt))
      .limit(30),
  ]);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Coupons & Customer Reviews"
        description="Create discount codes, track coupon usage, and approve or hide verified customer reviews."
        actions={
          canManagePromos ? (
            <Link
              href="/admin/marketing/create"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              <Plus className="h-4 w-4" />
              Create Coupon / Promo
            </Link>
          ) : undefined
        }
      />

      {/* Promotions Table */}
      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            Coupons &amp; Promotions ({promos.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Code</th>
                <th className="px-4 py-2.5">Type &amp; Value</th>
                <th className="px-4 py-2.5">Min Cart</th>
                <th className="px-4 py-2.5">Usage</th>
                <th className="px-4 py-2.5">Window</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Toggle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {promos.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-frf-forest/60">
                    No coupons created yet. Click <strong>Create Coupon / Promo</strong> to launch a
                    harvest offer.
                  </td>
                </tr>
              ) : (
                promos.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 font-mono font-bold text-frf-forest">
                      {p.code ?? 'AUTO'}
                    </td>
                    <td className="px-4 py-2.5">
                      {p.type === 'PERCENT_OFF'
                        ? `${p.value}% OFF`
                        : p.type === 'FLAT_OFF'
                          ? `${formatInrFromPaise(p.value)} OFF`
                          : p.type.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-2.5 font-mono">{formatInrFromPaise(p.minCartPaise)}</td>
                    <td className="px-4 py-2.5 font-mono">
                      {p.currentUses} / {p.usageLimitTotal ?? '∞'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {p.startsAt.toISOString().slice(0, 10)} → {p.endsAt.toISOString().slice(0, 10)}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge
                        status={p.isActive ? 'ACTIVE' : 'ARCHIVED'}
                        label={p.isActive ? 'Active' : 'Paused'}
                      />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {canManagePromos ? (
                        <form action={togglePromotionAction}>
                          <input type="hidden" name="promotion_id" value={p.id} />
                          <input type="hidden" name="is_active" value={String(!p.isActive)} />
                          <button
                            type="submit"
                            className="rounded-md border border-frf-forest/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                          >
                            {p.isActive ? 'Pause Coupon' : 'Activate Coupon'}
                          </button>
                        </form>
                      ) : (
                        <span className="text-[11px] text-frf-forest/45">Read-only</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Reviews Moderation */}
      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            Customer Reviews Moderation ({reviews.length})
          </h2>
          {canModerateReviews && (
            <Link
              href="/admin/reviews"
              className="text-xs font-semibold text-frf-terracotta hover:underline"
            >
              Open Full Reviews Desk →
            </Link>
          )}
        </div>
        <div className="divide-y divide-frf-forest/8 text-xs">
          {reviews.length === 0 ? (
            <p className="px-4 py-8 text-center text-frf-forest/60">
              No product reviews submitted yet (new reviews default to PENDING moderation).
            </p>
          ) : (
            reviews.map(({ review, productTitle }) => (
              <div key={review.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-semibold text-frf-forest">
                    {productTitle} · {'★'.repeat(review.rating)} ({review.rating}/5)
                  </p>
                  <p className="text-frf-forest/75">
                    {review.title ? `${review.title}: ` : ''}
                    {review.body ?? '—'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={review.status} />
                  {canModerateReviews && (
                    <form action={moderateReviewAction} className="inline-flex gap-1">
                      <input type="hidden" name="review_id" value={review.id} />
                      <button
                        type="submit"
                        name="status"
                        value="PUBLISHED"
                        className="rounded-md bg-frf-forest px-2.5 py-1 text-[11px] font-semibold text-frf-cream"
                      >
                        Publish
                      </button>
                      <button
                        type="submit"
                        name="status"
                        value="HIDDEN"
                        className="rounded-md border border-frf-forest/20 px-2.5 py-1 text-[11px] font-semibold text-frf-forest"
                      >
                        Hide
                      </button>
                    </form>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
