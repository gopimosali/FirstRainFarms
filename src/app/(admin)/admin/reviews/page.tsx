import Image from 'next/image';
import Link from 'next/link';
import { CheckCircle2, ExternalLink, MapPin, QrCode, Search, Sprout, Star } from 'lucide-react';
import { moderateReviewAction } from '@/app/(admin)/admin/marketing-actions';
import {
  ConsolePageHeader,
  MetricCard,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getAdminReviewsQueue } from '@/lib/reviews/queries';
import type { ReviewStatus } from '@/lib/reviews/types';

export const dynamic = 'force-dynamic';

interface AdminReviewsPageProps {
  searchParams: Promise<{
    status?: string;
    rating?: string;
    search_query?: string;
  }>;
}

const VALID_STATUS_FILTERS = new Set(['ALL', 'PENDING', 'PUBLISHED', 'HIDDEN']);

export default async function AdminReviewsPage({ searchParams }: AdminReviewsPageProps) {
  await requirePermission('reviews:moderate');
  const sp = await searchParams;

  const statusFilter = (
    sp.status && VALID_STATUS_FILTERS.has(sp.status.toUpperCase())
      ? sp.status.toUpperCase()
      : 'ALL'
  ) as ReviewStatus | 'ALL';
  const ratingFilter = sp.rating && /^[1-5]$/.test(sp.rating) ? Number(sp.rating) : null;
  const searchQuery = sp.search_query?.trim() ?? '';

  const { items, counts } = await getAdminReviewsQueue({
    status: statusFilter,
    rating: ratingFilter,
    searchQuery,
    limit: 60,
  });

  function buildFilterUrl(overrides: {
    status?: string;
    rating?: string | null;
    search_query?: string;
  }) {
    const params = new URLSearchParams();
    const nextStatus = overrides.status ?? statusFilter;
    const nextRating =
      overrides.rating !== undefined ? overrides.rating : ratingFilter ? String(ratingFilter) : null;
    const nextSearch = overrides.search_query ?? searchQuery;

    if (nextStatus && nextStatus !== 'ALL') params.set('status', nextStatus);
    if (nextRating) params.set('rating', nextRating);
    if (nextSearch) params.set('search_query', nextSearch);

    const qs = params.toString();
    return qs ? `/admin/reviews?${qs}` : '/admin/reviews';
  }

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Customer Reviews Moderation"
        description="Approve or hide 100% verified-purchase product reviews, inspect quarantined buyer photos, and monitor farm replies."
      />

      {/* KPI Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Pending Moderation"
          value={counts.pending}
          subtext="Awaiting review before storefront publish"
          href={buildFilterUrl({ status: 'PENDING' })}
          tone={counts.pending > 0 ? 'alert' : 'default'}
        />
        <MetricCard
          label="Published Reviews"
          value={counts.published}
          subtext="Live on product pages & JSON-LD"
          href={buildFilterUrl({ status: 'PUBLISHED' })}
          tone="success"
        />
        <MetricCard
          label="Average Verified Rating"
          value={counts.published > 0 ? `${counts.averagePublishedRating.toFixed(1)} / 5` : '—'}
          subtext="Across all published buyer reviews"
        />
        <MetricCard
          label="Hidden Reviews"
          value={counts.hidden}
          subtext="Removed from public display"
          href={buildFilterUrl({ status: 'HIDDEN' })}
        />
      </div>

      {/* Filters Toolbar */}
      <section className="rounded-xl border border-frf-forest/12 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'ALL', label: `All (${counts.total})` },
                { key: 'PENDING', label: `Pending (${counts.pending})` },
                { key: 'PUBLISHED', label: `Published (${counts.published})` },
                { key: 'HIDDEN', label: `Hidden (${counts.hidden})` },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <Link
                  key={tab.key}
                  href={buildFilterUrl({ status: tab.key })}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-frf-forest text-frf-cream'
                      : 'border border-frf-forest/15 bg-white text-frf-forest hover:bg-frf-cream'
                  }`}
                >
                  {tab.label}
                </Link>
              );
            })}
          </div>

          <form action="/admin/reviews" method="get" className="flex flex-wrap items-center gap-2">
            {statusFilter !== 'ALL' && (
              <input type="hidden" name="status" value={statusFilter} />
            )}
            <select
              name="rating"
              defaultValue={ratingFilter ? String(ratingFilter) : ''}
              className="h-9 rounded-lg border border-frf-forest/20 bg-white px-2.5 text-xs text-frf-forest"
            >
              <option value="">All Ratings</option>
              <option value="5">5 Stars</option>
              <option value="4">4 Stars</option>
              <option value="3">3 Stars</option>
              <option value="2">2 Stars</option>
              <option value="1">1 Star</option>
            </select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-frf-forest/40" />
              <input
                type="search"
                name="search_query"
                defaultValue={searchQuery}
                placeholder="Product, order #, text…"
                className="h-9 w-52 rounded-lg border border-frf-forest/20 bg-white pl-8 pr-3 text-xs text-frf-forest placeholder:text-frf-forest/40 focus:border-frf-terracotta focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="h-9 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              Filter
            </button>
          </form>
        </div>
      </section>

      {/* Moderation Queue List */}
      <section className="space-y-4">
        {items.length === 0 ? (
          <div className="rounded-xl border border-frf-forest/12 bg-white px-6 py-12 text-center shadow-2xs">
            <p className="text-sm font-semibold text-frf-forest">
              No verified reviews match the selected filters.
            </p>
            <p className="mt-1 text-xs text-frf-forest/65">
              Verified buyers can submit reviews once their First Rain Farms orders are marked
              DELIVERED.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <article
              key={item.id}
              className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-frf-forest/8 bg-frf-cream/40 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={item.status} />
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" />
                    Verified Order
                  </span>
                  <Link
                    href={`/admin/orders/${item.orderId}`}
                    className="font-mono font-bold text-frf-forest hover:text-frf-terracotta hover:underline"
                  >
                    {item.orderNumber}
                  </Link>
                  <span className="text-frf-forest/40">·</span>
                  <Link
                    href={`/products/${item.productSlug}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 font-semibold text-frf-forest hover:text-frf-terracotta"
                  >
                    {item.productTitle}
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                  <span className="text-frf-forest/60">({item.vendorName})</span>
                </div>

                <span className="font-mono text-[11px] text-frf-forest/60">
                  {item.createdAt.slice(0, 10)}
                  {item.editedAt ? ` · Edited ${item.editedAt.slice(0, 10)}` : ''}
                </span>
              </div>

              <div className="grid gap-4 p-4 lg:grid-cols-12">
                {/* Review Content */}
                <div className="space-y-2.5 lg:col-span-8">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-0.5 font-bold text-frf-ochre">
                      {Array.from({ length: item.rating }).map((_, idx) => (
                        <Star key={idx} className="h-3.5 w-3.5 fill-frf-ochre text-frf-ochre" />
                      ))}
                      <span className="ml-1 text-frf-forest">{item.rating}/5</span>
                    </span>
                    <span className="text-frf-forest/35">·</span>
                    <span className="font-semibold text-frf-forest">{item.reviewerName}</span>
                    {item.reviewerCity && (
                      <span className="inline-flex items-center gap-0.5 text-frf-forest/65">
                        <MapPin className="h-3 w-3 text-frf-terracotta" />
                        {item.reviewerCity}
                      </span>
                    )}
                    <span className="rounded bg-frf-cream px-2 py-0.5 text-[11px] text-frf-forest/80">
                      {item.variantLabel}
                    </span>
                    {item.batchCode && (
                      <span className="inline-flex items-center gap-1 rounded border border-frf-sage/30 px-2 py-0.5 font-mono text-[10px] font-semibold text-frf-sage">
                        <QrCode className="h-3 w-3" />
                        {item.batchCode}
                      </span>
                    )}
                  </div>

                  {item.title && (
                    <p className="font-heading text-sm font-bold text-frf-forest">{item.title}</p>
                  )}
                  <p className="whitespace-pre-line text-xs leading-relaxed text-frf-forest/80">
                    {item.body ?? 'No written comment (star rating only).'}
                  </p>

                  {/* Published CDN Photos */}
                  {item.photoUrls.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                        Published Photos ({item.photoUrls.length})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {item.photoUrls.map((url) => (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="relative h-16 w-16 overflow-hidden rounded-lg border border-frf-forest/15"
                          >
                            <Image src={url} alt="Published buyer photo" fill sizes="64px" className="object-cover" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Quarantine Photo Previews (Promote to Public CDN on Publish) */}
                  {item.pendingPhotoPreviews.length > 0 && (
                    <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50/50 p-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-900">
                        Quarantined Photos ({item.pendingPhotoPreviews.length}) — promoted to public
                        CDN on Publish
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {item.pendingPhotoPreviews.map((p) => (
                          <a
                            key={p.uploadId}
                            href={p.previewUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="block h-16 w-16 overflow-hidden rounded-lg border border-amber-300 bg-white"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={p.previewUrl}
                              alt="Quarantined customer photo preview"
                              className="h-full w-full object-cover"
                            />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {item.vendorReply && (
                    <div className="rounded-lg border border-frf-sage/30 bg-frf-cream/55 p-3">
                      <p className="inline-flex items-center gap-1 text-[11px] font-bold text-frf-forest">
                        <Sprout className="h-3.5 w-3.5 text-frf-terracotta" />
                        Producer Reply ({item.vendorName})
                      </p>
                      <p className="mt-1 text-xs text-frf-forest/80">{item.vendorReply}</p>
                    </div>
                  )}

                  {item.moderationNote && (
                    <p className="text-[11px] text-frf-forest/60">
                      <strong>Internal Note:</strong> {item.moderationNote}
                    </p>
                  )}
                </div>

                {/* Moderation Controls */}
                <div className="border-t border-frf-forest/10 pt-3 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
                  <form action={moderateReviewAction} className="space-y-2.5">
                    <input type="hidden" name="review_id" value={item.id} />
                    <div>
                      <label
                        htmlFor={`note-${item.id}`}
                        className="block text-[11px] font-semibold text-frf-forest/75"
                      >
                        Internal Moderation Note (optional)
                      </label>
                      <input
                        id={`note-${item.id}`}
                        type="text"
                        name="moderation_note"
                        maxLength={300}
                        defaultValue={item.moderationNote ?? ''}
                        placeholder="e.g., Verified jar photo, approved"
                        className="mt-1 h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5 text-xs text-frf-forest focus:border-frf-terracotta focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="submit"
                        name="status"
                        value="PUBLISHED"
                        className="h-9 flex-1 rounded-lg bg-frf-forest px-3 text-xs font-semibold text-frf-cream hover:bg-emerald-800"
                      >
                        Publish
                      </button>
                      <button
                        type="submit"
                        name="status"
                        value="HIDDEN"
                        className="h-9 flex-1 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        Hide
                      </button>
                      {item.status !== 'PENDING' && (
                        <button
                          type="submit"
                          name="status"
                          value="PENDING"
                          className="h-9 rounded-lg border border-frf-forest/20 bg-white px-2.5 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
                        >
                          Reset Pending
                        </button>
                      )}
                    </div>

                    {item.vendorReply && (
                      <div className="pt-1">
                        <button
                          type="submit"
                          name="status"
                          value={item.status}
                          formAction={async (fd) => {
                            'use server';
                            fd.set('clear_vendor_reply', 'true');
                            await moderateReviewAction(fd);
                          }}
                          className="text-[11px] font-semibold text-rose-700 hover:underline"
                        >
                          Clear Producer Reply
                        </button>
                      </div>
                    )}
                  </form>
                </div>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
