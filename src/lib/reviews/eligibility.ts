import { isDeliverableEmail } from '@/lib/auth/email-guard';
import type {
  ProductRatingSummary,
  RatingHistogramBucket,
  ReviewEligibilityCode,
} from './types';

export interface ReviewEligibilityUser {
  id: string;
  vendorId: string | null;
  phoneE164: string | null;
  email: string | null;
  emailVerified: boolean;
  emailIsSynthetic: boolean;
}

export interface ReviewEligibilityPurchaseRecord {
  orderItemId: string;
  productId: string;
  productVendorId: string;
  orderUserId: string | null;
  orderCustomerPhoneE164: string | null;
  orderCustomerEmail: string | null;
  orderPaymentStatus: string;
  orderFulfillmentStatus: string;
  vendorOrderPaymentStatus: string;
  vendorOrderFulfillmentStatus: string;
  existingReviewId: string | null;
}

const ELIGIBLE_PAYMENT_STATUSES = new Set(['PAID', 'PARTIALLY_REFUNDED']);
const BLOCKED_ORDER_FULFILLMENT_STATUSES = new Set(['CANCELLED', 'RTO']);

/**
 * Checks whether an authenticated user owns a given order.
 * - If the order was placed by a logged-in account (`orderUserId != null`), ONLY that exact user matches.
 * - If the order was placed via guest checkout (`orderUserId == null`), matches ONLY when the user has
 *   a verified phone OTP (`phoneE164`) or verified deliverable email matching the order's contact details.
 */
export function doesUserOwnOrderForReview(
  user: ReviewEligibilityUser,
  order: {
    orderUserId: string | null;
    orderCustomerPhoneE164: string | null;
    orderCustomerEmail: string | null;
  },
): boolean {
  if (order.orderUserId !== null) {
    return order.orderUserId === user.id;
  }

  if (
    user.phoneE164 &&
    order.orderCustomerPhoneE164 &&
    user.phoneE164.trim() === order.orderCustomerPhoneE164.trim()
  ) {
    return true;
  }

  if (
    user.emailVerified &&
    isDeliverableEmail(user.email, user.emailIsSynthetic) &&
    order.orderCustomerEmail &&
    user.email!.trim().toLowerCase() === order.orderCustomerEmail.trim().toLowerCase()
  ) {
    return true;
  }

  return false;
}

/**
 * Ironclad verified-purchase review eligibility gate.
 * Only authenticated customers who have paid for and received (`DELIVERED`) the specific product
 * — and have not already reviewed that order item — can submit a review.
 */
export function evaluateOrderItemReviewEligibility(input: {
  user: ReviewEligibilityUser | null;
  targetProductId: string;
  purchase: ReviewEligibilityPurchaseRecord;
}): { eligible: boolean; code: ReviewEligibilityCode; message: string } {
  const { user, targetProductId, purchase } = input;

  if (!user) {
    return {
      eligible: false,
      code: 'SIGN_IN_REQUIRED',
      message: 'Please sign in to submit a verified purchase review.',
    };
  }

  if (user.vendorId && user.vendorId === purchase.productVendorId) {
    return {
      eligible: false,
      code: 'SELF_REVIEW_FORBIDDEN',
      message: 'Producers cannot review their own products.',
    };
  }

  if (purchase.productId !== targetProductId) {
    return {
      eligible: false,
      code: 'PRODUCT_MISMATCH',
      message: 'The selected order item does not belong to this product.',
    };
  }

  if (!doesUserOwnOrderForReview(user, purchase)) {
    return {
      eligible: false,
      code: 'NOT_ORDER_OWNER',
      message: 'You can only review products purchased under your own verified account.',
    };
  }

  if (
    BLOCKED_ORDER_FULFILLMENT_STATUSES.has(purchase.orderFulfillmentStatus) ||
    BLOCKED_ORDER_FULFILLMENT_STATUSES.has(purchase.vendorOrderFulfillmentStatus)
  ) {
    return {
      eligible: false,
      code: 'ORDER_CANCELLED_OR_RTO',
      message: 'Cancelled or returned-to-origin orders are not eligible for reviews.',
    };
  }

  if (
    !ELIGIBLE_PAYMENT_STATUSES.has(purchase.orderPaymentStatus) ||
    !ELIGIBLE_PAYMENT_STATUSES.has(purchase.vendorOrderPaymentStatus)
  ) {
    return {
      eligible: false,
      code: 'PAYMENT_NOT_CONFIRMED',
      message: 'Only confirmed, paid orders (not refunded or pending) are eligible for reviews.',
    };
  }

  if (purchase.vendorOrderFulfillmentStatus !== 'DELIVERED') {
    return {
      eligible: false,
      code: 'NOT_DELIVERED_YET',
      message: 'You can submit your review once this harvest parcel has been delivered.',
    };
  }

  if (purchase.existingReviewId) {
    return {
      eligible: false,
      code: 'ALREADY_REVIEWED',
      message: 'You have already reviewed this purchase. You can edit your existing review instead.',
    };
  }

  return {
    eligible: true,
    code: 'ELIGIBLE',
    message: 'Eligible for verified-purchase review.',
  };
}

/**
 * Computes exact rating average (1 decimal place using integer tenths) and 5->1 star distribution.
 */
export function computeRatingSummary(
  rows: Array<{ rating: number; hasPhotos?: boolean }>,
): ProductRatingSummary {
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let totalReviews = 0;
  let sumStars = 0;
  let withPhotosCount = 0;

  for (const row of rows) {
    const r = Math.trunc(row.rating);
    if (r < 1 || r > 5) continue;
    counts[r as 1 | 2 | 3 | 4 | 5] += 1;
    sumStars += r;
    totalReviews += 1;
    if (row.hasPhotos) withPhotosCount += 1;
  }

  const averageRating =
    totalReviews === 0 ? 0 : Math.round((sumStars * 10) / totalReviews) / 10;

  const stars: Array<5 | 4 | 3 | 2 | 1> = [5, 4, 3, 2, 1];
  const histogram: RatingHistogramBucket[] = stars.map((star) => ({
    star,
    count: counts[star],
    percentage: totalReviews === 0 ? 0 : Math.round((counts[star] * 100) / totalReviews),
  }));

  return {
    averageRating,
    totalReviews,
    verifiedCount: totalReviews,
    withPhotosCount,
    histogram,
  };
}

export function extractCityFromShippingAddress(
  shippingAddressJson: Record<string, unknown> | null | undefined,
): string | null {
  if (!shippingAddressJson || typeof shippingAddressJson !== 'object') return null;
  const rawCity = shippingAddressJson.city;
  if (typeof rawCity !== 'string') return null;
  const cleaned = rawCity.trim().slice(0, 100);
  return cleaned.length > 0 ? cleaned : null;
}
