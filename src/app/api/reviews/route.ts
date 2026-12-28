import { and, eq, inArray, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import {
  evaluateOrderItemReviewEligibility,
  extractCityFromShippingAddress,
} from '@/lib/reviews/eligibility';
import { createReviewSchema } from '@/lib/reviews/validation';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * POST /api/reviews
 * Strictly allows ONLY authenticated buyers with a PAID & DELIVERED order item for the product
 * to submit 1 review per delivered order item. New reviews enter PENDING moderation.
 */
export async function POST(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json(
      { error: 'Please sign in to submit a verified purchase review.', code: 'SIGN_IN_REQUIRED' },
      { status: 401 },
    );
  }

  const rl = await checkSlidingLimit({
    prefix: 'reviews:create',
    identifier: session.user.id,
    requests: 10,
    window: '1 h',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: rl.unavailable
          ? 'Review service is temporarily unavailable. Please try again shortly.'
          : 'You have submitted too many reviews recently. Please try again later.',
        code: rl.unavailable ? 'RATE_LIMITER_UNAVAILABLE' : 'RATE_LIMITED',
      },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = createReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid review submission',
        code: 'VALIDATION_ERROR',
      },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const uniquePhotoUploadIds = Array.from(new Set(input.photo_upload_ids));
  const db = getDb();

  try {
    const result = await db.transaction(async (tx) => {
      // Lock the target order item row to prevent concurrent duplicate review races
      await tx.execute(
        sql`SELECT id FROM public.order_items WHERE id = ${input.order_item_id} FOR UPDATE`,
      );

      const [row] = await tx
        .select({
          orderItemId: schema.orderItems.id,
          productId: schema.orderItems.productId,
          variantLabel: schema.orderItems.variantLabelSnapshot,
          batchCode: schema.orderItems.batchCodeSnapshot,
          productSlug: schema.products.slug,
          productVendorId: schema.products.vendorId,
          orderId: schema.orders.id,
          orderUserId: schema.orders.userId,
          orderCustomerPhoneE164: schema.orders.customerPhoneE164,
          orderCustomerEmail: schema.orders.customerEmail,
          orderPaymentStatus: schema.orders.paymentStatus,
          orderFulfillmentStatus: schema.orders.fulfillmentStatus,
          orderShippingAddressJson: schema.orders.shippingAddressJson,
          vendorOrderPaymentStatus: schema.vendorOrders.paymentStatus,
          vendorOrderFulfillmentStatus: schema.vendorOrders.fulfillmentStatus,
          existingReviewId: schema.productReviews.id,
        })
        .from(schema.orderItems)
        .innerJoin(schema.orders, eq(schema.orderItems.orderId, schema.orders.id))
        .innerJoin(schema.vendorOrders, eq(schema.orderItems.vendorOrderId, schema.vendorOrders.id))
        .innerJoin(schema.products, eq(schema.orderItems.productId, schema.products.id))
        .leftJoin(
          schema.productReviews,
          eq(schema.productReviews.orderItemId, schema.orderItems.id),
        )
        .where(eq(schema.orderItems.id, input.order_item_id))
        .limit(1);

      if (!row) {
        return {
          ok: false as const,
          status: 404,
          code: 'ORDER_ITEM_NOT_FOUND',
          error: 'Purchased order item could not be found.',
        };
      }

      const eligibility = evaluateOrderItemReviewEligibility({
        user: {
          id: session.user.id,
          vendorId: session.user.vendorId,
          phoneE164: session.user.phoneE164,
          email: session.user.email,
          emailVerified: session.user.emailVerified,
          emailIsSynthetic: session.user.emailIsSynthetic,
        },
        targetProductId: input.product_id,
        purchase: {
          orderItemId: row.orderItemId,
          productId: row.productId,
          productVendorId: row.productVendorId,
          orderUserId: row.orderUserId,
          orderCustomerPhoneE164: row.orderCustomerPhoneE164,
          orderCustomerEmail: row.orderCustomerEmail,
          orderPaymentStatus: row.orderPaymentStatus,
          orderFulfillmentStatus: row.orderFulfillmentStatus,
          vendorOrderPaymentStatus: row.vendorOrderPaymentStatus,
          vendorOrderFulfillmentStatus: row.vendorOrderFulfillmentStatus,
          existingReviewId: row.existingReviewId,
        },
      });

      if (!eligibility.eligible) {
        const status =
          eligibility.code === 'ALREADY_REVIEWED'
            ? 409
            : eligibility.code === 'NOT_ORDER_OWNER' || eligibility.code === 'SELF_REVIEW_FORBIDDEN'
              ? 403
              : 422;
        return {
          ok: false as const,
          status,
          code: eligibility.code,
          error: eligibility.message,
        };
      }

      // Verify any attached customer review photos are owner-bound & magic-byte verified in quarantine
      if (uniquePhotoUploadIds.length > 0) {
        const validUploads = await tx
          .select({ id: schema.uploads.id })
          .from(schema.uploads)
          .where(
            and(
              inArray(schema.uploads.id, uniquePhotoUploadIds),
              eq(schema.uploads.ownerUserId, session.user.id),
              eq(schema.uploads.purpose, 'review_photo'),
              inArray(schema.uploads.status, ['VERIFIED', 'PROMOTED']),
            ),
          );

        if (validUploads.length !== uniquePhotoUploadIds.length) {
          return {
            ok: false as const,
            status: 422,
            code: 'INVALID_REVIEW_PHOTOS',
            error: 'One or more attached photos have not finished verification. Please re-upload and try again.',
          };
        }
      }

      const reviewerCity = extractCityFromShippingAddress(row.orderShippingAddressJson);

      const [created] = await tx
        .insert(schema.productReviews)
        .values({
          productId: row.productId,
          userId: session.user.id,
          orderItemId: row.orderItemId,
          rating: input.rating,
          title: input.title,
          body: input.body,
          photoUrlsJson: [],
          photoUploadIdsJson: uniquePhotoUploadIds.length > 0 ? uniquePhotoUploadIds : null,
          reviewerCity,
          status: 'PENDING',
        })
        .returning();

      return {
        ok: true as const,
        productSlug: row.productSlug,
        review: {
          id: created!.id,
          product_id: created!.productId,
          order_item_id: created!.orderItemId,
          rating: created!.rating,
          title: created!.title,
          body: created!.body,
          status: created!.status,
          variant_label: row.variantLabel,
          batch_code: row.batchCode,
          reviewer_city: created!.reviewerCity,
          created_at: created!.createdAt.toISOString(),
        },
      };
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status },
      );
    }

    revalidatePath(`/products/${result.productSlug}`);
    revalidatePath('/account');
    revalidatePath('/admin/reviews');
    revalidatePath('/admin/marketing');

    return NextResponse.json(
      {
        ok: true,
        review: result.review,
        message: 'Thank you! Your verified review has been submitted for quick moderation.',
      },
      { status: 201 },
    );
  } catch (err) {
    const pgCode = (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      return NextResponse.json(
        {
          error: 'You have already reviewed this purchase.',
          code: 'ALREADY_REVIEWED',
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: 'Unable to submit your review right now. Please try again.' },
      { status: 500 },
    );
  }
}
