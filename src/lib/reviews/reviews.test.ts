import { describe, expect, it } from 'vitest';
import {
  computeRatingSummary,
  doesUserOwnOrderForReview,
  evaluateOrderItemReviewEligibility,
  extractCityFromShippingAddress,
  type ReviewEligibilityPurchaseRecord,
  type ReviewEligibilityUser,
} from './eligibility';
import {
  createReviewSchema,
  formatReviewerDisplayName,
  moderateReviewSchema,
  updateReviewSchema,
  vendorReplySchema,
} from './validation';

const PRODUCT_A = '11111111-1111-4111-8111-111111111111';
const PRODUCT_B = '22222222-2222-4222-8222-222222222222';
const ORDER_ITEM_1 = '33333333-3333-4333-8333-333333333333';
const VENDOR_1 = '44444444-4444-4444-8444-444444444444';
const VENDOR_2 = '55555555-5555-4555-8555-555555555555';

const baseUser: ReviewEligibilityUser = {
  id: 'user-buyer-1',
  vendorId: null,
  phoneE164: '+919876543210',
  email: 'priya@example.com',
  emailVerified: true,
  emailIsSynthetic: false,
};

const baseDeliveredPurchase: ReviewEligibilityPurchaseRecord = {
  orderItemId: ORDER_ITEM_1,
  productId: PRODUCT_A,
  productVendorId: VENDOR_1,
  orderUserId: 'user-buyer-1',
  orderCustomerPhoneE164: '+919876543210',
  orderCustomerEmail: 'priya@example.com',
  orderPaymentStatus: 'PAID',
  orderFulfillmentStatus: 'DELIVERED',
  vendorOrderPaymentStatus: 'PAID',
  vendorOrderFulfillmentStatus: 'DELIVERED',
  existingReviewId: null,
};

describe('Verified-Purchase Product Review Eligibility Engine', () => {
  it('allows an authenticated buyer with a PAID & DELIVERED order item', () => {
    const res = evaluateOrderItemReviewEligibility({
      user: baseUser,
      targetProductId: PRODUCT_A,
      purchase: baseDeliveredPurchase,
    });
    expect(res.eligible).toBe(true);
    expect(res.code).toBe('ELIGIBLE');
  });

  it('allows multi-vendor partial delivery when the specific vendor sub-order is DELIVERED', () => {
    const res = evaluateOrderItemReviewEligibility({
      user: baseUser,
      targetProductId: PRODUCT_A,
      purchase: {
        ...baseDeliveredPurchase,
        orderFulfillmentStatus: 'PARTIALLY_SHIPPED',
        vendorOrderFulfillmentStatus: 'DELIVERED',
        orderPaymentStatus: 'PARTIALLY_REFUNDED',
        vendorOrderPaymentStatus: 'PAID',
      },
    });
    expect(res.eligible).toBe(true);
  });

  it('blocks unauthenticated guests from reviewing', () => {
    const res = evaluateOrderItemReviewEligibility({
      user: null,
      targetProductId: PRODUCT_A,
      purchase: baseDeliveredPurchase,
    });
    expect(res.eligible).toBe(false);
    expect(res.code).toBe('SIGN_IN_REQUIRED');
  });

  it('blocks a vendor from reviewing their own village product, but allows reviewing another producer', () => {
    const ownVendorRes = evaluateOrderItemReviewEligibility({
      user: { ...baseUser, vendorId: VENDOR_1 },
      targetProductId: PRODUCT_A,
      purchase: baseDeliveredPurchase,
    });
    expect(ownVendorRes.eligible).toBe(false);
    expect(ownVendorRes.code).toBe('SELF_REVIEW_FORBIDDEN');

    const otherVendorRes = evaluateOrderItemReviewEligibility({
      user: { ...baseUser, vendorId: VENDOR_2 },
      targetProductId: PRODUCT_A,
      purchase: baseDeliveredPurchase,
    });
    expect(otherVendorRes.eligible).toBe(true);
  });

  it('blocks cross-product order item spoofing (cannot review Product B using Product A order item)', () => {
    const res = evaluateOrderItemReviewEligibility({
      user: baseUser,
      targetProductId: PRODUCT_B,
      purchase: baseDeliveredPurchase,
    });
    expect(res.eligible).toBe(false);
    expect(res.code).toBe('PRODUCT_MISMATCH');
  });

  it('blocks another user from claiming someone else’s logged-in order even if phone/email match', () => {
    const res = evaluateOrderItemReviewEligibility({
      user: { ...baseUser, id: 'user-other-2' },
      targetProductId: PRODUCT_A,
      purchase: baseDeliveredPurchase,
    });
    expect(res.eligible).toBe(false);
    expect(res.code).toBe('NOT_ORDER_OWNER');
  });

  it('matches guest-checkout orders ONLY via verified phone OTP or verified deliverable email', () => {
    const guestOrder = {
      orderUserId: null,
      orderCustomerPhoneE164: '+919876543210',
      orderCustomerEmail: 'priya@example.com',
    };

    // Verified phone OTP match
    expect(
      doesUserOwnOrderForReview(
        {
          id: 'u1',
          vendorId: null,
          phoneE164: '+919876543210',
          email: '919876543210@phone.firstrainfarms.internal',
          emailVerified: false,
          emailIsSynthetic: true,
        },
        guestOrder,
      ),
    ).toBe(true);

    // Verified deliverable email match (case-insensitive)
    expect(
      doesUserOwnOrderForReview(
        {
          id: 'u2',
          vendorId: null,
          phoneE164: null,
          email: 'PRIYA@EXAMPLE.COM',
          emailVerified: true,
          emailIsSynthetic: false,
        },
        guestOrder,
      ),
    ).toBe(true);

    // Unverified email must NOT match
    expect(
      doesUserOwnOrderForReview(
        {
          id: 'u3',
          vendorId: null,
          phoneE164: null,
          email: 'priya@example.com',
          emailVerified: false,
          emailIsSynthetic: false,
        },
        guestOrder,
      ),
    ).toBe(false);

    // Synthetic email must NOT match
    expect(
      doesUserOwnOrderForReview(
        {
          id: 'u4',
          vendorId: null,
          phoneE164: '+919111111111',
          email: 'priya@example.com',
          emailVerified: true,
          emailIsSynthetic: true,
        },
        guestOrder,
      ),
    ).toBe(false);
  });

  it('rejects unpaid, failed, expired, or fully refunded orders', () => {
    for (const badStatus of ['PENDING', 'FAILED', 'EXPIRED', 'REFUNDED', 'PAID_REFUND_REQUIRED']) {
      const res = evaluateOrderItemReviewEligibility({
        user: baseUser,
        targetProductId: PRODUCT_A,
        purchase: {
          ...baseDeliveredPurchase,
          orderPaymentStatus: badStatus,
        },
      });
      expect(res.eligible).toBe(false);
      expect(res.code).toBe('PAYMENT_NOT_CONFIRMED');
    }
  });

  it('rejects cancelled, RTO, and not-yet-delivered orders', () => {
    for (const cancelledStatus of ['CANCELLED', 'RTO']) {
      const res = evaluateOrderItemReviewEligibility({
        user: baseUser,
        targetProductId: PRODUCT_A,
        purchase: {
          ...baseDeliveredPurchase,
          orderFulfillmentStatus: cancelledStatus,
        },
      });
      expect(res.eligible).toBe(false);
      expect(res.code).toBe('ORDER_CANCELLED_OR_RTO');
    }

    for (const transitStatus of ['UNFULFILLED', 'BATCHED_FOR_EXPORT', 'PACKING', 'READY_TO_SHIP', 'SHIPPED']) {
      const res = evaluateOrderItemReviewEligibility({
        user: baseUser,
        targetProductId: PRODUCT_A,
        purchase: {
          ...baseDeliveredPurchase,
          vendorOrderFulfillmentStatus: transitStatus,
        },
      });
      expect(res.eligible).toBe(false);
      expect(res.code).toBe('NOT_DELIVERED_YET');
    }
  });

  it('rejects duplicate reviews on an already-reviewed order item', () => {
    const res = evaluateOrderItemReviewEligibility({
      user: baseUser,
      targetProductId: PRODUCT_A,
      purchase: {
        ...baseDeliveredPurchase,
        existingReviewId: '66666666-6666-4666-8666-666666666666',
      },
    });
    expect(res.eligible).toBe(false);
    expect(res.code).toBe('ALREADY_REVIEWED');
  });
});

describe('Rating Summary Aggregation, Privacy Formatting & Validation', () => {
  it('computes exact rating averages and star histogram percentages', () => {
    const empty = computeRatingSummary([]);
    expect(empty.averageRating).toBe(0);
    expect(empty.totalReviews).toBe(0);
    expect(empty.histogram.map((b) => b.count)).toEqual([0, 0, 0, 0, 0]);

    const summary = computeRatingSummary([
      { rating: 5, hasPhotos: true },
      { rating: 5, hasPhotos: false },
      { rating: 4, hasPhotos: true },
    ]);
    expect(summary.totalReviews).toBe(3);
    expect(summary.withPhotosCount).toBe(2);
    expect(summary.averageRating).toBe(4.7);
    expect(summary.histogram).toEqual([
      { star: 5, count: 2, percentage: 67 },
      { star: 4, count: 1, percentage: 33 },
      { star: 3, count: 0, percentage: 0 },
      { star: 2, count: 0, percentage: 0 },
      { star: 1, count: 0, percentage: 0 },
    ]);
  });

  it('masks PII in public reviewer display names and extracts shipping city safely', () => {
    expect(formatReviewerDisplayName('Priya Sharma')).toBe('Priya S.');
    expect(formatReviewerDisplayName('Ananya Lakshmi Rao')).toBe('Ananya R.');
    expect(formatReviewerDisplayName('Karthik')).toBe('Karthik');
    expect(formatReviewerDisplayName('user@example.com')).toBe('Verified Buyer');
    expect(formatReviewerDisplayName('+919876543210')).toBe('Verified Buyer');
    expect(formatReviewerDisplayName('')).toBe('Verified Buyer');

    expect(extractCityFromShippingAddress({ city: '  Bengaluru  ' })).toBe('Bengaluru');
    expect(extractCityFromShippingAddress({})).toBeNull();
  });

  it('validates review submission, edit, moderation, and vendor reply schemas', () => {
    expect(
      createReviewSchema.safeParse({
        product_id: PRODUCT_A,
        order_item_id: ORDER_ITEM_1,
        rating: 5,
        title: '  Authentic aroma  ',
        body: 'Fresh batch delivered intact.',
      }).success,
    ).toBe(true);

    // Rejects out-of-range rating & too many photos
    expect(
      createReviewSchema.safeParse({
        product_id: PRODUCT_A,
        order_item_id: ORDER_ITEM_1,
        rating: 6,
      }).success,
    ).toBe(false);
    expect(
      createReviewSchema.safeParse({
        product_id: PRODUCT_A,
        order_item_id: ORDER_ITEM_1,
        rating: 4,
        photo_upload_ids: [PRODUCT_A, PRODUCT_B, ORDER_ITEM_1, VENDOR_1],
      }).success,
    ).toBe(false);

    expect(updateReviewSchema.safeParse({ rating: 0 }).success).toBe(false);
    expect(moderateReviewSchema.safeParse({ status: 'PUBLISHED' }).success).toBe(true);
    expect(moderateReviewSchema.safeParse({ status: 'DELETED' }).success).toBe(false);
    expect(vendorReplySchema.safeParse({ vendor_reply: 'Hi' }).success).toBe(false);
    expect(
      vendorReplySchema.safeParse({ vendor_reply: 'Thank you from our farm in Tenali!' }).success,
    ).toBe(true);
  });
});
