'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  ImagePlus,
  Lock,
  MapPin,
  MessageSquareHeart,
  QrCode,
  ShieldCheck,
  Sprout,
  ThumbsUp,
  Truck,
  X,
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useState } from 'react';
import type {
  ProductReviewsResponse,
  PublicProductReview,
  ReviewSortOption,
} from '@/lib/reviews/types';
import { MAX_REVIEW_PHOTOS } from '@/lib/reviews/validation';
import { StarRatingDisplay, StarRatingInput } from './star-rating';

interface UploadedPhotoDraft {
  uploadId: string;
  previewUrl: string;
  name: string;
}

function formatReviewDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function ProductReviewsSection({
  productId,
  productSlug,
  productTitle,
  initialData,
}: {
  productId: string;
  productSlug: string;
  productTitle: string;
  initialData: ProductReviewsResponse;
}) {
  const [data, setData] = useState<ProductReviewsResponse>(initialData);
  const [sort, setSort] = useState<ReviewSortOption>('recent');
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [withPhotosOnly, setWithPhotosOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  // Composer state
  const [selectedOrderItemId, setSelectedOrderItemId] = useState<string>('');
  const [rating, setRating] = useState<number>(5);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [uploadedPhotos, setUploadedPhotos] = useState<UploadedPhotoDraft[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Edit own review state
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [editRating, setEditRating] = useState<number>(5);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Helpful vote notice + photo lightbox
  const [votingReviewId, setVotingReviewId] = useState<string | null>(null);
  const [voteNotice, setVoteNotice] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const applyReviewResponse = useCallback((json: ProductReviewsResponse) => {
    setData(json);
    setSelectedOrderItemId((prev) => {
      if (prev && json.viewer.eligibleItems.some((item) => item.orderItemId === prev)) {
        return prev;
      }
      return json.viewer.eligibleItems[0]?.orderItemId ?? '';
    });
  }, []);

  const fetchReviews = useCallback(
    async (opts: {
      nextSort: ReviewSortOption;
      nextStar: number | null;
      nextWithPhotos: boolean;
      nextPage: number;
    }) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          sort: opts.nextSort,
          page: String(opts.nextPage),
          limit: '10',
        });
        if (opts.nextStar) params.set('rating', String(opts.nextStar));
        if (opts.nextWithPhotos) params.set('with_photos', 'true');

        const res = await fetch(
          `/api/products/${encodeURIComponent(productId)}/reviews?${params.toString()}`,
          { credentials: 'include', cache: 'no-store' },
        );
        if (!res.ok) return;
        const json = (await res.json()) as ProductReviewsResponse;
        applyReviewResponse(json);
      } finally {
        setLoading(false);
      }
    },
    [applyReviewResponse, productId],
  );

  // Hydrate personalized verified-purchase eligibility & helpful votes after SSR
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      sort,
      page: String(page),
      limit: '10',
    });
    if (starFilter) params.set('rating', String(starFilter));
    if (withPhotosOnly) params.set('with_photos', 'true');

    fetch(`/api/products/${encodeURIComponent(productId)}/reviews?${params.toString()}`, {
      credentials: 'include',
      cache: 'no-store',
    })
      .then((res) => (res.ok ? (res.json() as Promise<ProductReviewsResponse>) : null))
      .then((json) => {
        if (active && json) applyReviewResponse(json);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applyReviewResponse, productId, sort, starFilter, withPhotosOnly, page]);

  async function handlePhotoSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (uploadedPhotos.length >= MAX_REVIEW_PHOTOS) {
      setFeedback({
        type: 'error',
        text: `You can attach up to ${MAX_REVIEW_PHOTOS} photos per review.`,
      });
      return;
    }

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFeedback({
        type: 'error',
        text: 'Please upload a JPEG, PNG, or WebP photo.',
      });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setFeedback({
        type: 'error',
        text: 'Each review photo must be 5 MB or smaller.',
      });
      return;
    }

    setUploadingPhoto(true);
    setFeedback(null);
    try {
      const presignRes = await fetch('/api/uploads/presign', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: 'review_photo',
          content_type: file.type,
          content_length: file.size,
        }),
      });
      const presignJson = (await presignRes.json()) as {
        upload_id?: string;
        upload_url?: string;
        error?: string;
      };
      if (!presignRes.ok || !presignJson.upload_id || !presignJson.upload_url) {
        setFeedback({
          type: 'error',
          text: presignJson.error ?? 'Photo upload is temporarily unavailable. You can still submit your star rating and written review.',
        });
        return;
      }

      const putRes = await fetch(presignJson.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!putRes.ok) {
        setFeedback({
          type: 'error',
          text: 'Could not upload photo to storage. Please retry or submit without photos.',
        });
        return;
      }

      const verifyRes = await fetch('/api/uploads/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          upload_id: presignJson.upload_id,
          promote_to_public: false,
        }),
      });
      const verifyJson = (await verifyRes.json()) as { ok?: boolean; error?: string };
      if (!verifyRes.ok || !verifyJson.ok) {
        setFeedback({
          type: 'error',
          text: verifyJson.error ?? 'Photo verification failed. Please choose a valid image.',
        });
        return;
      }

      const previewUrl = URL.createObjectURL(file);
      setUploadedPhotos((prev) => [
        ...prev,
        { uploadId: presignJson.upload_id!, previewUrl, name: file.name },
      ]);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error uploading photo. You can still submit your review without photos.',
      });
    } finally {
      setUploadingPhoto(false);
    }
  }

  function removeDraftPhoto(uploadId: string) {
    setUploadedPhotos((prev) => {
      const target = prev.find((p) => p.uploadId === uploadId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.uploadId !== uploadId);
    });
  }

  async function handleSubmitReview(e: FormEvent) {
    e.preventDefault();
    const orderItemId = selectedOrderItemId || data.viewer.eligibleItems[0]?.orderItemId;
    if (!orderItemId) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: productId,
          order_item_id: orderItemId,
          rating,
          title: title.trim() || undefined,
          body: body.trim() || undefined,
          photo_upload_ids: uploadedPhotos.map((p) => p.uploadId),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !json.ok) {
        setFeedback({
          type: 'error',
          text: json.error ?? 'Could not submit your review. Please try again.',
        });
        return;
      }

      setTitle('');
      setBody('');
      setRating(5);
      uploadedPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setUploadedPhotos([]);
      setFeedback({
        type: 'success',
        text:
          json.message ??
          'Thank you! Your verified review has been submitted for quick moderation.',
      });

      await fetchReviews({
        nextSort: sort,
        nextStar: starFilter,
        nextWithPhotos: withPhotosOnly,
        nextPage: 1,
      });
      setPage(1);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error submitting review. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  function startEditing(review: PublicProductReview) {
    setEditingReviewId(review.id);
    setEditRating(review.rating);
    setEditTitle(review.title ?? '');
    setEditBody(review.body ?? '');
    setFeedback(null);
  }

  async function handleSaveEdit(e: FormEvent, reviewId: string) {
    e.preventDefault();
    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(reviewId)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: editRating,
          title: editTitle.trim() || undefined,
          body: editBody.trim() || undefined,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !json.ok) {
        setFeedback({
          type: 'error',
          text: json.error ?? 'Could not update your review.',
        });
        return;
      }
      setEditingReviewId(null);
      setFeedback({
        type: 'success',
        text:
          json.message ??
          'Your updated review has been submitted for quick moderation.',
      });
      await fetchReviews({
        nextSort: sort,
        nextStar: starFilter,
        nextWithPhotos: withPhotosOnly,
        nextPage: page,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error saving your edited review.',
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleHelpful(review: PublicProductReview) {
    if (!data.viewer.isAuthenticated) {
      setVoteNotice('Please sign in to mark verified reviews as helpful.');
      return;
    }
    if (review.isOwnReview) return;

    setVotingReviewId(review.id);
    setVoteNotice(null);
    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(review.id)}/helpful`, {
        method: 'POST',
        credentials: 'include',
      });
      const json = (await res.json()) as {
        ok?: boolean;
        voted?: boolean;
        helpful_count?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setVoteNotice(json.error ?? 'Unable to record vote right now.');
        return;
      }
      setData((prev) => ({
        ...prev,
        reviews: prev.reviews.map((r) =>
          r.id === review.id
            ? {
                ...r,
                viewerVotedHelpful: Boolean(json.voted),
                helpfulCount:
                  typeof json.helpful_count === 'number' ? json.helpful_count : r.helpfulCount,
              }
            : r,
        ),
      }));
    } catch {
      setVoteNotice('Network error recording vote. Please try again.');
    } finally {
      setVotingReviewId(null);
    }
  }

  const { summary, reviews, pagination, viewer } = data;
  const loginReturnUrl = `/login?next=${encodeURIComponent(`/products/${productSlug}#write-review`)}`;

  return (
    <section
      id="customer-reviews"
      aria-labelledby="customer-reviews-heading"
      className="mt-14 scroll-mt-24 border-t border-frf-forest/12 pt-10"
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-frf-terracotta">
            <ShieldCheck className="h-4 w-4" />
            100% Verified-Buyer Reviews
          </p>
          <h2
            id="customer-reviews-heading"
            className="mt-1 font-heading text-2xl font-bold text-frf-forest sm:text-3xl"
          >
            Customer Notes on {productTitle}
          </h2>
          <p className="mt-1 text-sm text-frf-forest/70">
            Every rating below is linked to a confirmed, delivered First Rain Farms purchase.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-frf-sage/35 bg-frf-cream/80 px-3.5 py-1.5 text-xs font-semibold text-frf-forest">
          <Lock className="h-3.5 w-3.5 text-frf-terracotta" />
          Verified Purchasers Only
        </span>
      </div>

      {/* Rating Summary + Verified Purchase Composer Grid */}
      <div className="mt-7 grid gap-6 lg:grid-cols-12">
        {/* Left: Rating Breakdown Card */}
        <div className="frf-paper-card rounded-3xl p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-center gap-4">
            <div className="text-center">
              <p className="font-heading text-4xl font-bold tabular-nums text-frf-forest sm:text-5xl">
                {summary.totalReviews > 0 ? summary.averageRating.toFixed(1) : '—'}
              </p>
              <div className="mt-1 flex justify-center">
                <StarRatingDisplay rating={summary.averageRating} size="sm" />
              </div>
              <p className="mt-1 text-xs text-frf-forest/65">
                {summary.totalReviews === 0
                  ? 'No reviews yet'
                  : `${summary.totalReviews} verified ${summary.totalReviews === 1 ? 'review' : 'reviews'}`}
              </p>
            </div>

            <div className="min-w-0 flex-1 space-y-2 border-l border-frf-forest/10 pl-4">
              {summary.histogram.map((bucket) => {
                const isSelected = starFilter === bucket.star;
                return (
                  <button
                    key={bucket.star}
                    type="button"
                    disabled={summary.totalReviews === 0}
                    onClick={() => {
                      setStarFilter(isSelected ? null : bucket.star);
                      setPage(1);
                    }}
                    className={`group flex min-h-7 w-full items-center gap-2 rounded-lg px-1.5 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-frf-cream font-bold text-frf-forest ring-1 ring-frf-terracotta/40'
                        : 'hover:bg-frf-cream/60'
                    } disabled:cursor-default disabled:hover:bg-transparent`}
                  >
                    <span className="w-8 shrink-0 font-semibold tabular-nums text-frf-forest">
                      {bucket.star}★
                    </span>
                    <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-frf-forest/10">
                      <span
                        className="block h-full rounded-full bg-frf-ochre transition-all duration-300"
                        style={{ width: `${bucket.percentage}%` }}
                      />
                    </span>
                    <span className="w-9 shrink-0 text-right font-mono text-[11px] tabular-nums text-frf-forest/70">
                      {bucket.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-frf-forest/10 pt-4 text-[11px] text-frf-forest/70">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              No anonymous or unverified ratings
            </span>
            {summary.withPhotosCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-frf-cream px-2.5 py-1 font-semibold text-frf-forest">
                <Camera className="h-3.5 w-3.5 text-frf-terracotta" />
                {summary.withPhotosCount} with buyer photos
              </span>
            )}
          </div>
        </div>

        {/* Right: Verified-Purchase Gate / Composer */}
        <div
          id="write-review"
          className="frf-paper-card scroll-mt-24 rounded-3xl p-5 sm:p-6 lg:col-span-7"
        >
          {feedback && (
            <div
              className={`mb-4 rounded-2xl border px-4 py-3 text-xs font-medium ${
                feedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50/90 text-emerald-900'
                  : 'border-rose-200 bg-rose-50/90 text-rose-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {!viewer.isAuthenticated ? (
            <div className="flex h-full flex-col justify-between gap-4">
              <div>
                <h3 className="font-heading text-lg font-bold text-frf-forest">
                  Bought This Harvest? Share Your Experience
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-frf-forest/75">
                  To keep every First Rain Farms review honest and traceable, only customers with a
                  delivered order of <strong>{productTitle}</strong> can rate or review it.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={loginReturnUrl}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-frf-forest px-6 text-xs font-bold text-frf-cream transition-colors hover:bg-frf-terracotta"
                >
                  Sign In to Review Your Purchase
                </Link>
                <span className="text-xs text-frf-forest/60">
                  Sign in with the phone number or Google email used at checkout.
                </span>
              </div>
            </div>
          ) : viewer.eligibilityCode === 'SELF_REVIEW_FORBIDDEN' ? (
            <div className="space-y-2">
              <h3 className="font-heading text-lg font-bold text-frf-forest">
                Producer Account Detected
              </h3>
              <p className="text-sm text-frf-forest/75">
                Village producers cannot rate their own harvests. You can read and respond to
                published buyer feedback in your{' '}
                <Link href="/vendor/reviews" className="font-semibold text-frf-terracotta underline">
                  Vendor Reviews Desk
                </Link>
                .
              </p>
            </div>
          ) : viewer.canReview ? (
            <form onSubmit={handleSubmitReview} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-heading text-lg font-bold text-frf-forest">
                    Write Your Verified Review
                  </h3>
                  <p className="text-xs text-frf-forest/70">
                    Your review is tied to your delivered harvest batch and appears once moderated.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Verified Delivery
                </span>
              </div>

              {/* Select which delivered order item if customer bought more than once */}
              {viewer.eligibleItems.length > 1 ? (
                <div>
                  <label
                    htmlFor="review-order-item"
                    className="block text-xs font-semibold text-frf-forest"
                  >
                    Which delivered purchase are you reviewing?
                  </label>
                  <select
                    id="review-order-item"
                    value={selectedOrderItemId || viewer.eligibleItems[0]?.orderItemId || ''}
                    onChange={(e) => setSelectedOrderItemId(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-xs font-medium text-frf-forest focus:border-frf-terracotta focus:outline-none"
                  >
                    {viewer.eligibleItems.map((item) => (
                      <option key={item.orderItemId} value={item.orderItemId}>
                        {item.variantLabel}
                        {item.batchCode ? ` · Batch ${item.batchCode}` : ''} · Order{' '}
                        {item.orderNumber}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                viewer.eligibleItems[0] && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-frf-forest/12 bg-frf-cream/60 px-3 py-2 text-xs text-frf-forest/80">
                    <span className="font-semibold text-frf-forest">
                      {viewer.eligibleItems[0].variantLabel}
                    </span>
                    {viewer.eligibleItems[0].batchCode && (
                      <span className="font-mono text-[11px] text-frf-terracotta">
                        Batch {viewer.eligibleItems[0].batchCode}
                      </span>
                    )}
                    <span className="text-frf-forest/50">·</span>
                    <span className="font-mono text-[11px]">
                      Order {viewer.eligibleItems[0].orderNumber}
                    </span>
                  </div>
                )
              )}

              <div>
                <p className="text-xs font-semibold text-frf-forest">Your Rating *</p>
                <div className="mt-1">
                  <StarRatingInput value={rating} onChange={setRating} disabled={submitting} />
                </div>
              </div>

              <div className="grid gap-3">
                <div>
                  <label
                    htmlFor="review-title-input"
                    className="block text-xs font-semibold text-frf-forest"
                  >
                    Headline (optional)
                  </label>
                  <input
                    id="review-title-input"
                    type="text"
                    maxLength={150}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Rich aroma just like grandmother's kitchen"
                    className="mt-1 h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest placeholder:text-frf-forest/40 focus:border-frf-terracotta focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="review-body-input"
                    className="block text-xs font-semibold text-frf-forest"
                  >
                    Tasting notes, freshness &amp; packaging (optional)
                  </label>
                  <textarea
                    id="review-body-input"
                    rows={3}
                    maxLength={2000}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="How did this harvest taste, smell, and arrive? Mention anything helpful for fellow shoppers."
                    className="mt-1 w-full rounded-xl border border-frf-forest/20 bg-white px-3.5 py-2.5 text-sm text-frf-forest placeholder:text-frf-forest/40 focus:border-frf-terracotta focus:outline-none"
                  />
                </div>
              </div>

              {/* Optional Verified Photo Attachment */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-frf-forest">
                    Add Photos (optional · up to {MAX_REVIEW_PHOTOS})
                  </span>
                  {uploadedPhotos.length < MAX_REVIEW_PHOTOS && (
                    <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta">
                      <ImagePlus className="h-4 w-4" />
                      {uploadingPhoto ? 'Uploading…' : 'Attach Photo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploadingPhoto || submitting}
                        onChange={handlePhotoSelect}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>

                {uploadedPhotos.length > 0 && (
                  <div className="flex flex-wrap gap-2.5">
                    {uploadedPhotos.map((photo) => (
                      <div
                        key={photo.uploadId}
                        className="relative h-16 w-16 overflow-hidden rounded-xl border border-frf-forest/15 bg-frf-cream"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.previewUrl}
                          alt={photo.name}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          aria-label={`Remove ${photo.name}`}
                          onClick={() => removeDraftPhoto(photo.uploadId)}
                          className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-frf-forest/85 text-white hover:bg-frf-terracotta"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-[11px] text-frf-forest/60">
                  Reviews are checked by our team before publishing to keep feedback genuine.
                </p>
                <button
                  type="submit"
                  disabled={submitting || uploadingPhoto}
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-frf-forest px-6 text-xs font-bold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? 'Submitting…' : 'Submit Verified Review'}
                </button>
              </div>
            </form>
          ) : viewer.eligibilityCode === 'NOT_DELIVERED_YET' ? (
            <div className="flex h-full flex-col justify-center gap-2">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
                <Truck className="h-3.5 w-3.5" />
                Order On Its Way
              </span>
              <h3 className="font-heading text-lg font-bold text-frf-forest">
                Review Unlocks Right After Delivery
              </h3>
              <p className="text-sm leading-relaxed text-frf-forest/75">
                We see your confirmed purchase of <strong>{productTitle}</strong>! Once your harvest
                parcel is marked delivered, you&apos;ll be able to rate and review it right here.
              </p>
              <Link
                href="/account"
                className="mt-1 inline-flex w-fit items-center text-xs font-semibold text-frf-terracotta hover:underline"
              >
                Track your orders in Account →
              </Link>
            </div>
          ) : viewer.eligibilityCode === 'ALL_PURCHASES_REVIEWED' ? (
            <div className="flex h-full flex-col justify-center gap-2">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Thank You for Reviewing
              </span>
              <h3 className="font-heading text-lg font-bold text-frf-forest">
                You&apos;ve Reviewed Your Delivered Purchase
              </h3>
              <p className="text-sm text-frf-forest/75">
                Every delivered purchase gets one verified review. You can edit your submitted review
                below anytime.
              </p>
            </div>
          ) : (
            <div className="flex h-full flex-col justify-center gap-2">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-frf-cream px-3 py-1 text-xs font-semibold text-frf-forest">
                <Lock className="h-3.5 w-3.5 text-frf-terracotta" />
                Verified Purchases Only
              </span>
              <h3 className="font-heading text-lg font-bold text-frf-forest">
                Only Verified Buyers Can Rate This Harvest
              </h3>
              <p className="text-sm leading-relaxed text-frf-forest/75">
                We couldn&apos;t find a delivered order for <strong>{productTitle}</strong> under
                your account. Order and receive this harvest first to unlock verified ratings and
                photos.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Viewer's Own Submitted Reviews (including PENDING / HIDDEN) with Edit Support */}
      {viewer.myReviews.length > 0 && (
        <div className="mt-6 rounded-2xl border border-frf-forest/15 bg-frf-cream/55 p-4 sm:p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-frf-terracotta">
            Your Verified {viewer.myReviews.length === 1 ? 'Review' : 'Reviews'}
          </p>
          <div className="mt-3 space-y-3">
            {viewer.myReviews.map((myReview) => {
              const isEditing = editingReviewId === myReview.id;
              return (
                <div
                  key={myReview.id}
                  className="rounded-2xl border border-frf-forest/12 bg-white p-4"
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => handleSaveEdit(e, myReview.id)}
                      className="space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-frf-forest">Edit Your Review</p>
                        <button
                          type="button"
                          onClick={() => setEditingReviewId(null)}
                          className="text-xs font-semibold text-frf-forest/65 hover:text-frf-terracotta"
                        >
                          Cancel
                        </button>
                      </div>
                      <StarRatingInput
                        value={editRating}
                        onChange={setEditRating}
                        disabled={savingEdit}
                      />
                      <input
                        type="text"
                        maxLength={150}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder="Headline (optional)"
                        className="h-10 w-full rounded-xl border border-frf-forest/20 px-3 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
                      />
                      <textarea
                        rows={3}
                        maxLength={2000}
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        placeholder="Update your tasting notes..."
                        className="w-full rounded-xl border border-frf-forest/20 px-3 py-2 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-frf-forest/60">
                          Edited reviews return to quick moderation before republishing.
                        </span>
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className="min-h-10 rounded-full bg-frf-forest px-5 text-xs font-bold text-frf-cream hover:bg-frf-terracotta disabled:opacity-50"
                        >
                          {savingEdit ? 'Saving…' : 'Save Changes'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <StarRatingDisplay rating={myReview.rating} size="sm" />
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              myReview.status === 'PUBLISHED'
                                ? 'bg-emerald-50 text-emerald-800'
                                : myReview.status === 'PENDING'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-stone-100 text-stone-600'
                            }`}
                          >
                            {myReview.status === 'PENDING' && <Clock className="h-3 w-3" />}
                            {myReview.status === 'PUBLISHED'
                              ? 'Published'
                              : myReview.status === 'PENDING'
                                ? 'Pending Moderation'
                                : 'Hidden by Moderator'}
                          </span>
                          <span className="text-xs text-frf-forest/60">
                            {myReview.variantLabel}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => startEditing(myReview)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-full border border-frf-forest/20 px-3 text-xs font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                      </div>
                      {myReview.title && (
                        <p className="font-heading text-sm font-bold text-frf-forest">
                          {myReview.title}
                        </p>
                      )}
                      {myReview.body && (
                        <p className="whitespace-pre-line text-sm text-frf-forest/80">
                          {myReview.body}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter & Sort Controls */}
      {summary.totalReviews > 0 && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-b border-frf-forest/10 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setWithPhotosOnly((prev) => !prev);
                setPage(1);
              }}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                withPhotosOnly
                  ? 'border-frf-forest bg-frf-forest text-frf-cream'
                  : 'border-frf-forest/20 bg-white text-frf-forest hover:border-frf-terracotta'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              With Photos ({summary.withPhotosCount})
            </button>

            {starFilter !== null && (
              <button
                type="button"
                onClick={() => {
                  setStarFilter(null);
                  setPage(1);
                }}
                className="inline-flex min-h-10 items-center gap-1 rounded-full bg-frf-terracotta/12 px-3.5 text-xs font-semibold text-frf-terracotta hover:bg-frf-terracotta/20"
              >
                {starFilter} Stars Only
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="review-sort-select" className="text-xs font-medium text-frf-forest/65">
              Sort by
            </label>
            <select
              id="review-sort-select"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as ReviewSortOption);
                setPage(1);
              }}
              className="h-10 rounded-full border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest focus:border-frf-terracotta focus:outline-none"
            >
              <option value="recent">Most Recent</option>
              <option value="helpful">Most Helpful</option>
              <option value="highest">Highest Rated</option>
              <option value="lowest">Lowest Rated</option>
            </select>
          </div>
        </div>
      )}

      {voteNotice && (
        <p className="mt-3 text-xs font-medium text-frf-terracotta">{voteNotice}</p>
      )}

      {/* Published Reviews Feed */}
      <div className={`mt-6 space-y-4 ${loading ? 'opacity-65 transition-opacity' : ''}`}>
        {reviews.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-frf-forest/20 bg-white/60 px-6 py-10 text-center">
            <MessageSquareHeart className="mx-auto h-8 w-8 text-frf-sage" />
            <p className="mt-3 font-heading text-base font-bold text-frf-forest">
              {summary.totalReviews === 0
                ? 'Be the first verified buyer to share notes on this harvest'
                : 'No reviews match this filter'}
            </p>
            <p className="mt-1 text-xs text-frf-forest/65">
              {summary.totalReviews === 0
                ? 'Ratings open automatically as soon as your First Rain Farms order is delivered.'
                : 'Try clearing the star or photo filter to see all verified reviews.'}
            </p>
            {(starFilter !== null || withPhotosOnly) && (
              <button
                type="button"
                onClick={() => {
                  setStarFilter(null);
                  setWithPhotosOnly(false);
                  setPage(1);
                }}
                className="mt-4 inline-flex min-h-10 items-center rounded-full border border-frf-forest/25 bg-white px-4 text-xs font-semibold text-frf-forest hover:border-frf-terracotta"
              >
                Show All Verified Reviews
              </button>
            )}
          </div>
        ) : (
          reviews.map((review) => (
            <article
              key={review.id}
              className="rounded-3xl border border-frf-forest/12 bg-white p-5 shadow-[0_2px_8px_rgba(30,63,50,0.03)] sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StarRatingDisplay rating={review.rating} size="sm" />
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" />
                      Verified Purchase
                    </span>
                  </div>
                  {review.title && (
                    <h3 className="font-heading text-base font-bold text-frf-forest">
                      {review.title}
                    </h3>
                  )}
                </div>

                <div className="text-right text-xs text-frf-forest/60">
                  <p className="font-semibold text-frf-forest">{review.reviewerDisplayName}</p>
                  <p className="mt-0.5 flex flex-wrap items-center justify-end gap-1.5">
                    {review.reviewerCity && (
                      <span className="inline-flex items-center gap-0.5">
                        <MapPin className="h-3 w-3 text-frf-terracotta" />
                        {review.reviewerCity}
                      </span>
                    )}
                    <span>·</span>
                    <time dateTime={review.createdAt}>{formatReviewDate(review.createdAt)}</time>
                  </p>
                </div>
              </div>

              {/* Variant & Traceable Harvest Batch Pill */}
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-full bg-frf-cream/80 px-2.5 py-0.5 font-medium text-frf-forest/80">
                  Pack: {review.variantLabel}
                </span>
                {review.batchCode && (
                  <Link
                    href={`/batch/${review.batchCode}`}
                    className="inline-flex items-center gap-1 rounded-full border border-frf-sage/30 bg-white px-2.5 py-0.5 font-mono font-semibold text-frf-sage hover:border-frf-terracotta hover:text-frf-terracotta"
                  >
                    <QrCode className="h-3 w-3" />
                    Batch {review.batchCode}
                  </Link>
                )}
              </div>

              {review.body && (
                <p className="mt-3.5 whitespace-pre-line text-sm leading-relaxed text-frf-forest/85">
                  {review.body}
                </p>
              )}

              {/* Customer Photos */}
              {review.photoUrls.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2.5">
                  {review.photoUrls.map((url, idx) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => setLightboxUrl(url)}
                      className="relative h-20 w-20 overflow-hidden rounded-xl border border-frf-forest/15 bg-frf-cream transition-transform hover:scale-[1.03]"
                    >
                      <Image
                        src={url}
                        alt={`Verified buyer photo ${idx + 1} for ${productTitle}`}
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}

              {/* Village Producer Reply */}
              {review.vendorReply && (
                <div className="mt-4 rounded-2xl border border-frf-sage/30 bg-frf-cream/55 p-4">
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold text-frf-forest">
                    <Sprout className="h-3.5 w-3.5 text-frf-terracotta" />
                    Note from {review.vendorName} · {review.vendorVillage}
                  </p>
                  <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-frf-forest/80">
                    {review.vendorReply}
                  </p>
                </div>
              )}

              {/* Footer: Helpful Vote */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-frf-forest/8 pt-3">
                <button
                  type="button"
                  disabled={review.isOwnReview || votingReviewId === review.id}
                  onClick={() => handleToggleHelpful(review)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                    review.viewerVotedHelpful
                      ? 'border-frf-forest bg-frf-forest text-frf-cream'
                      : 'border-frf-forest/15 bg-frf-ivory/60 text-frf-forest/80 hover:border-frf-terracotta hover:text-frf-terracotta'
                  } disabled:cursor-not-allowed disabled:opacity-55`}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  Helpful
                  {review.helpfulCount > 0 ? ` (${review.helpfulCount})` : ''}
                </button>

                {review.editedAt && (
                  <span className="text-[11px] text-frf-forest/45">
                    Edited {formatReviewDate(review.editedAt)}
                  </span>
                )}
              </div>
            </article>
          ))
        )}
      </div>

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="min-h-11 rounded-full border border-frf-forest/20 bg-white px-5 text-xs font-semibold text-frf-forest hover:border-frf-terracotta disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-xs font-medium text-frf-forest/70">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= pagination.totalPages || loading}
            onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
            className="min-h-11 rounded-full border border-frf-forest/20 bg-white px-5 text-xs font-semibold text-frf-forest hover:border-frf-terracotta disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}

      {/* Photo Lightbox Modal */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Customer review photo preview"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <button
            type="button"
            aria-label="Close image preview"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-frf-forest hover:bg-white"
          >
            <X className="h-5 w-5" />
          </button>
          <div
            className="relative max-h-[85vh] max-w-3xl overflow-hidden rounded-2xl bg-black"
            onClick={(e) => e.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxUrl}
              alt={`Verified buyer photo for ${productTitle}`}
              className="max-h-[85vh] w-auto object-contain"
            />
          </div>
        </div>
      )}
    </section>
  );
}
