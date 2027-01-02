import {
  ArrowRight,
  Clock,
  MapPin,
  Package,
  ShoppingBag,
  Sprout,
  Star,
  Wallet,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { Suspense } from 'react';
import { PendingInviteBanner } from '@/components/auth/PendingInviteBanner';
import {
  AccountOrdersSection,
  type CustomerOrderSummaryRow,
} from '@/components/store/account-orders-section';
import { AccountSectionHeader, AccountStatusPill } from '@/components/store/account-shell';
import { StarRatingDisplay } from '@/components/store/star-rating';
import { VillageHarvestShareCard } from '@/components/store/VillageHarvestShareCard';
import { formatAccountDate } from '@/lib/account/dashboard-formatters';
import type { OrderShareContext } from '@/lib/brand/harvest-share';
import type {
  AccountPendingReviewItem,
  AccountSubmittedReviewItem,
} from '@/lib/reviews/types';
import { formatInrFromPaise } from '@/lib/tax/gst';

export interface AccountOverviewProps {
  customerName: string;
  walletBalancePaise: number;
  walletNextExpiryIso: string | null;
  totalOrderCount: number;
  activeOrderCount: number;
  deliveredOrderCount: number;
  savedAddressCount: number;
  defaultAddressCity: string | null;
  defaultAddressPincode: string | null;
  profileHref?: string;
  pendingInvite: {
    email: string;
    roleLabel: string;
    isVendor: boolean;
    canAcceptDirectly: boolean;
  } | null;
  orders: CustomerOrderSummaryRow[];
  pendingReviewItems: AccountPendingReviewItem[];
  submittedReviews: AccountSubmittedReviewItem[];
  shareContext: OrderShareContext | null;
}

export function AccountOverviewContent({
  customerName,
  walletBalancePaise,
  walletNextExpiryIso,
  totalOrderCount,
  activeOrderCount,
  deliveredOrderCount,
  savedAddressCount,
  defaultAddressCity,
  defaultAddressPincode,
  profileHref = '/account/profile',
  pendingInvite,
  orders,
  pendingReviewItems,
  submittedReviews,
  shareContext,
}: AccountOverviewProps) {
  const orderSubtext =
    totalOrderCount === 0
      ? 'No village harvests ordered yet'
      : [
          activeOrderCount > 0 ? `${activeOrderCount} in progress` : null,
          deliveredOrderCount > 0 ? `${deliveredOrderCount} delivered` : null,
        ]
          .filter(Boolean)
          .join(' · ') || 'View order history below';

  const walletSubtext =
    walletBalancePaise > 0
      ? walletNextExpiryIso
        ? `Credit active · Next expiry ${formatAccountDate(walletNextExpiryIso)}`
        : 'Ready to apply at prepaid checkout'
      : 'Credits from referrals or claims appear here';

  const addressSubtext =
    savedAddressCount === 0
      ? 'Add an address for 1-tap checkout'
      : defaultAddressCity
        ? `Default: ${defaultAddressCity}${defaultAddressPincode ? ` (${defaultAddressPincode})` : ''}`
        : `${savedAddressCount} address${savedAddressCount === 1 ? '' : 'es'} ready at checkout`;

  return (
    <div className="space-y-8">
      {/* Structured Page Header */}
      <header className="flex flex-col gap-3 border-b border-frf-forest/10 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-frf-terracotta">
            Customer Dashboard
          </p>
          <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight text-frf-forest sm:text-3xl">
            Welcome back, {customerName}
          </h1>
          <p className="mt-1 text-sm text-frf-forest/70">
            Track your village harvests, apply wallet credits, and manage delivery addresses.
          </p>
        </div>

        <Link
          href="/shop"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
        >
          <ShoppingBag className="h-4 w-4" />
          Browse Harvests
        </Link>
      </header>

      {/* Pending Team Invitation Banner (when applicable) */}
      {pendingInvite && (
        <PendingInviteBanner
          email={pendingInvite.email}
          roleLabel={pendingInvite.roleLabel}
          isVendor={pendingInvite.isVendor}
          canAcceptDirectly={pendingInvite.canAcceptDirectly}
        />
      )}

      {/* Summary KPI Strip — 3 real metrics with consistent padding, radius & typographic hierarchy */}
      <section aria-label="Account summary" className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-frf-forest/60">
              Wallet Balance
            </p>
            <Wallet className="h-4 w-4 text-frf-terracotta" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-frf-forest">
            {formatInrFromPaise(Math.max(0, walletBalancePaise))}
          </p>
          <p className="mt-1.5 text-xs text-frf-forest/65">{walletSubtext}</p>
        </div>

        <div className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-frf-forest/60">
              Orders Placed
            </p>
            <Package className="h-4 w-4 text-frf-terracotta" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-frf-forest">
            {totalOrderCount}
          </p>
          <p className="mt-1.5 text-xs text-frf-forest/65">{orderSubtext}</p>
        </div>

        <Link
          href={`${profileHref}#saved-addresses`}
          className="group block rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs transition-colors hover:border-frf-terracotta/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-frf-terracotta/40"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-frf-forest/60">
              Saved Addresses
            </p>
            <MapPin className="h-4 w-4 text-frf-terracotta" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-frf-forest">
            {savedAddressCount}
          </p>
          <p className="mt-1.5 flex items-center justify-between gap-2 text-xs text-frf-forest/65">
            <span className="truncate">{addressSubtext}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-frf-forest/40 transition-transform group-hover:translate-x-0.5 group-hover:text-frf-terracotta" />
          </p>
        </Link>
      </section>

      {/* Delivered Harvests Ready to Review */}
      {pendingReviewItems.length > 0 && (
        <section aria-label="Delivered harvests ready to review" className="space-y-4">
          <AccountSectionHeader
            title="Harvests Ready to Review"
            count={pendingReviewItems.length}
            subtitle="Share honest notes from your kitchen to help fellow families and village producers."
          />

          <div
            className={
              pendingReviewItems.length === 1
                ? 'grid grid-cols-1'
                : 'grid gap-4 sm:grid-cols-2'
            }
          >
            {pendingReviewItems.map((item) => (
              <div
                key={item.orderItemId}
                className="flex flex-col justify-between gap-4 rounded-xl border border-frf-forest/12 bg-white p-4 shadow-2xs sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-frf-forest/10 bg-frf-cream">
                    {item.productImageUrl ? (
                      <Image
                        src={item.productImageUrl}
                        alt={item.productTitle}
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-frf-forest/40">
                        <Sprout className="h-5 w-5" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-semibold text-frf-terracotta">
                      {item.villageOrigin} · Order {item.orderNumber}
                    </p>
                    <p className="mt-0.5 truncate font-heading text-sm font-bold text-frf-forest sm:text-base">
                      {item.productTitle}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-frf-forest/65">
                      {item.variantLabel}
                      {item.batchCode ? ` · Batch ${item.batchCode}` : ''}
                    </p>
                  </div>
                </div>

                <Link
                  href={`/products/${item.productSlug}#write-review`}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
                >
                  <Star className="h-3.5 w-3.5 fill-frf-ochre text-frf-ochre" />
                  Write Review
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Orders List with URL-synced Status Filter */}
      <Suspense
        fallback={
          <div className="rounded-xl border border-frf-forest/12 bg-white p-6 text-sm text-frf-forest/60">
            Loading orders…
          </div>
        }
      >
        <AccountOrdersSection orders={orders} totalOrderCount={totalOrderCount} />
      </Suspense>

      {/* Submitted Verified Reviews */}
      {submittedReviews.length > 0 && (
        <section aria-label="Your verified reviews" className="space-y-4">
          <AccountSectionHeader
            title="Your Verified Reviews"
            count={submittedReviews.length}
            subtitle="Reviews posted from your delivered orders."
          />

          <div className="divide-y divide-frf-forest/8 overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
            {submittedReviews.map((review) => {
              const reviewTone =
                review.status === 'PUBLISHED'
                  ? 'success'
                  : review.status === 'PENDING'
                    ? 'warning'
                    : 'neutral';
              const reviewLabel =
                review.status === 'PUBLISHED'
                  ? 'Published'
                  : review.status === 'PENDING'
                    ? 'Pending Moderation'
                    : 'Hidden';

              return (
                <article key={review.id} className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/products/${review.productSlug}#customer-reviews`}
                        className="font-heading text-sm font-bold text-frf-forest transition-colors hover:text-frf-terracotta sm:text-base"
                      >
                        {review.productTitle}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-frf-forest/65">
                        <StarRatingDisplay rating={review.rating} size="xs" showNumeric />
                        <span aria-hidden="true">·</span>
                        <span>{review.variantLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatAccountDate(review.createdAt)}</span>
                      </div>
                    </div>

                    <AccountStatusPill
                      label={reviewLabel}
                      tone={reviewTone}
                      icon={review.status === 'PENDING' ? <Clock className="h-3 w-3" /> : undefined}
                    />
                  </div>

                  {review.title && (
                    <p className="mt-3 text-sm font-semibold text-frf-forest">{review.title}</p>
                  )}
                  {review.body && (
                    <p className="mt-1 text-sm leading-relaxed text-frf-forest/75">
                      {review.body}
                    </p>
                  )}
                  {review.vendorReply && (
                    <div className="mt-3 rounded-lg border-l-2 border-frf-terracotta/55 bg-frf-cream/55 px-3.5 py-2.5 text-xs leading-relaxed text-frf-forest/85">
                      <span className="font-semibold text-frf-forest">Producer reply: </span>
                      {review.vendorReply}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Subtle Village Harvest Share Card (only when a paid, non-cancelled order exists) */}
      {shareContext && <VillageHarvestShareCard share={shareContext} variant="compact" />}
    </div>
  );
}
