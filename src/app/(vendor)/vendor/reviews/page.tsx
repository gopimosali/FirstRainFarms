import Image from 'next/image';
import Link from 'next/link';
import { CheckCircle2, ExternalLink, MapPin, MessageSquare, QrCode, Sprout, Star } from 'lucide-react';
import {
  ConsolePageHeader,
  MetricCard,
} from '@/components/console/ConsolePrimitives';
import { requireVendorScope } from '@/lib/auth/guards';
import { getVendorProductReviews } from '@/lib/reviews/queries';
import { replyToVendorReviewAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function VendorReviewsPage() {
  const { session, vendorId } = await requireVendorScope('products:read');
  const canReply = session.permissions.has('products:write');

  const { items, averageRating, totalPublished, awaitingReplyCount } =
    await getVendorProductReviews(vendorId);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Customer Reviews"
        description="Verified buyer ratings and tasting notes on your village harvests. Share a warm producer reply to connect directly with customers."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <MetricCard
          label="Average Harvest Rating"
          value={totalPublished > 0 ? `${averageRating.toFixed(1)} / 5` : '—'}
          subtext="Across all published buyer reviews"
          tone="success"
        />
        <MetricCard
          label="Published Verified Reviews"
          value={totalPublished}
          subtext="100% tied to delivered First Rain orders"
        />
        <MetricCard
          label="Awaiting Farm Reply"
          value={awaitingReplyCount}
          subtext="Respond to thank buyers or share harvest notes"
          tone={awaitingReplyCount > 0 ? 'alert' : 'default'}
        />
      </div>

      <section className="space-y-4">
        {items.length === 0 ? (
          <div className="rounded-xl border border-frf-forest/12 bg-white px-6 py-12 text-center shadow-2xs">
            <MessageSquare className="mx-auto h-8 w-8 text-frf-sage" />
            <p className="mt-3 font-heading text-base font-bold text-frf-forest">
              No published customer reviews yet
            </p>
            <p className="mt-1 text-xs text-frf-forest/65">
              Once customers receive your harvests and First Rain Farms moderates their reviews,
              they will appear here for you to read and reply to.
            </p>
          </div>
        ) : (
          items.map((review) => (
            <article
              key={review.id}
              className="rounded-xl border border-frf-forest/12 bg-white p-4 shadow-2xs sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-0.5 text-frf-ochre">
                      {Array.from({ length: review.rating }).map((_, idx) => (
                        <Star key={idx} className="h-3.5 w-3.5 fill-frf-ochre text-frf-ochre" />
                      ))}
                      <span className="ml-1 text-xs font-bold text-frf-forest">
                        {review.rating}/5
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" />
                      Verified Purchase
                    </span>
                    <Link
                      href={`/products/${review.productSlug}#customer-reviews`}
                      target="_blank"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-frf-forest hover:text-frf-terracotta"
                    >
                      {review.productTitle}
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-frf-forest/65">
                    <span className="font-semibold text-frf-forest">
                      {review.reviewerDisplayName}
                    </span>
                    {review.reviewerCity && (
                      <span className="inline-flex items-center gap-0.5">
                        <MapPin className="h-3 w-3 text-frf-terracotta" />
                        {review.reviewerCity}
                      </span>
                    )}
                    <span>·</span>
                    <span>{review.variantLabel}</span>
                    {review.batchCode && (
                      <span className="inline-flex items-center gap-1 font-mono text-frf-sage">
                        <QrCode className="h-3 w-3" />
                        {review.batchCode}
                      </span>
                    )}
                  </div>
                </div>

                <span className="font-mono text-[11px] text-frf-forest/55">
                  {review.createdAt.slice(0, 10)}
                </span>
              </div>

              {review.title && (
                <h3 className="mt-3 font-heading text-sm font-bold text-frf-forest">
                  {review.title}
                </h3>
              )}
              {review.body && (
                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-frf-forest/80">
                  {review.body}
                </p>
              )}

              {review.photoUrls.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {review.photoUrls.map((url) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="relative h-16 w-16 overflow-hidden rounded-lg border border-frf-forest/15"
                    >
                      <Image src={url} alt="Customer harvest photo" fill sizes="64px" className="object-cover" />
                    </a>
                  ))}
                </div>
              )}

              {/* Existing Reply or Reply Form */}
              <div className="mt-4 border-t border-frf-forest/10 pt-3">
                {review.vendorReply && (
                  <div className="mb-3 rounded-xl border border-frf-sage/30 bg-frf-cream/55 p-3">
                    <p className="inline-flex items-center gap-1 text-[11px] font-bold text-frf-forest">
                      <Sprout className="h-3.5 w-3.5 text-frf-terracotta" />
                      Your Published Farm Reply
                    </p>
                    <p className="mt-1 whitespace-pre-line text-xs text-frf-forest/80">
                      {review.vendorReply}
                    </p>
                  </div>
                )}

                {canReply ? (
                  <form action={replyToVendorReviewAction} className="space-y-2">
                    <input type="hidden" name="review_id" value={review.id} />
                    <label
                      htmlFor={`reply-${review.id}`}
                      className="block text-[11px] font-semibold text-frf-forest"
                    >
                      {review.vendorReply ? 'Update Your Farm Reply' : 'Reply as Village Producer'}
                    </label>
                    <textarea
                      id={`reply-${review.id}`}
                      name="vendor_reply"
                      rows={2}
                      required
                      minLength={5}
                      maxLength={1000}
                      defaultValue={review.vendorReply ?? ''}
                      placeholder="Thank the buyer or share a note about how this harvest batch was crafted..."
                      className="w-full rounded-xl border border-frf-forest/20 bg-white px-3 py-2 text-xs text-frf-forest placeholder:text-frf-forest/40 focus:border-frf-terracotta focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex min-h-10 items-center rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
                    >
                      {review.vendorReply ? 'Save Updated Reply' : 'Publish Farm Reply'}
                    </button>
                  </form>
                ) : (
                  <p className="text-[11px] text-frf-forest/55">
                    Read-only view (`products:write` permission required to post farm replies).
                  </p>
                )}
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
