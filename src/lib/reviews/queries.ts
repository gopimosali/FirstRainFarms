import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { isDeliverableEmail } from '@/lib/auth/email-guard';
import { getDb, schema } from '@/lib/db';
import { createPresignedReadUrl } from '@/lib/storage/r2';
import {
  computeRatingSummary,
  evaluateOrderItemReviewEligibility,
  type ReviewEligibilityUser,
} from './eligibility';
import type {
  AccountPendingReviewItem,
  AccountSubmittedReviewItem,
  AdminReviewQueueItem,
  EligiblePurchaseItem,
  ProductRatingBadge,
  ProductReviewsResponse,
  PublicProductReview,
  ReviewEligibilityCode,
  ReviewSortOption,
  ReviewStatus,
  VendorProductReviewItem,
  ViewerProductReviewState,
} from './types';
import { formatReviewerDisplayName } from './validation';

function buildOrderOwnershipFilter(user: ReviewEligibilityUser) {
  const clauses = [eq(schema.orders.userId, user.id)];

  if (user.phoneE164) {
    clauses.push(
      and(
        isNull(schema.orders.userId),
        eq(schema.orders.customerPhoneE164, user.phoneE164),
      )!,
    );
  }

  if (user.emailVerified && isDeliverableEmail(user.email, user.emailIsSynthetic)) {
    clauses.push(
      and(
        isNull(schema.orders.userId),
        sql`LOWER(${schema.orders.customerEmail}) = ${user.email!.trim().toLowerCase()}`,
      )!,
    );
  }

  return clauses.length === 1 ? clauses[0]! : or(...clauses)!;
}

/**
 * Batch aggregates PUBLISHED rating badges for a list of products (zero N+1 queries).
 */
export async function getProductRatingSummaryMap(
  productIds: string[],
): Promise<Map<string, ProductRatingBadge>> {
  const map = new Map<string, ProductRatingBadge>();
  if (productIds.length === 0) return map;

  const db = getDb();
  const rows = await db
    .select({
      productId: schema.productReviews.productId,
      reviewCount: sql<number>`COUNT(*)::int`,
      sumRating: sql<number>`COALESCE(SUM(${schema.productReviews.rating}), 0)::int`,
    })
    .from(schema.productReviews)
    .where(
      and(
        inArray(schema.productReviews.productId, productIds),
        eq(schema.productReviews.status, 'PUBLISHED'),
      ),
    )
    .groupBy(schema.productReviews.productId);

  for (const row of rows) {
    const count = Number(row.reviewCount ?? 0);
    if (count <= 0) continue;
    const sum = Number(row.sumRating ?? 0);
    map.set(row.productId, {
      averageRating: Math.round((sum * 10) / count) / 10,
      reviewCount: count,
    });
  }

  return map;
}

/**
 * Computes the authenticated viewer's exact verified-purchase eligibility & existing reviews for a product.
 */
export async function getViewerProductReviewState(input: {
  productId: string;
  productVendorId: string;
  user: ReviewEligibilityUser | null;
}): Promise<ViewerProductReviewState> {
  if (!input.user) {
    return {
      isAuthenticated: false,
      canReview: false,
      eligibilityCode: 'SIGN_IN_REQUIRED',
      pendingDeliveryCount: 0,
      eligibleItems: [],
      myReviews: [],
    };
  }

  const user = input.user;

  if (user.vendorId && user.vendorId === input.productVendorId) {
    return {
      isAuthenticated: true,
      canReview: false,
      eligibilityCode: 'SELF_REVIEW_FORBIDDEN',
      pendingDeliveryCount: 0,
      eligibleItems: [],
      myReviews: [],
    };
  }

  const db = getDb();

  const [purchaseRows, ownReviewRows] = await Promise.all([
    db
      .select({
        orderItemId: schema.orderItems.id,
        productId: schema.orderItems.productId,
        variantLabel: schema.orderItems.variantLabelSnapshot,
        batchCode: schema.orderItems.batchCodeSnapshot,
        orderId: schema.orders.id,
        orderNumber: schema.orders.orderNumber,
        orderUserId: schema.orders.userId,
        orderCustomerPhoneE164: schema.orders.customerPhoneE164,
        orderCustomerEmail: schema.orders.customerEmail,
        orderPaymentStatus: schema.orders.paymentStatus,
        orderFulfillmentStatus: schema.orders.fulfillmentStatus,
        orderCreatedAt: schema.orders.createdAt,
        vendorOrderPaymentStatus: schema.vendorOrders.paymentStatus,
        vendorOrderFulfillmentStatus: schema.vendorOrders.fulfillmentStatus,
        vendorOrderDeliveredAt: schema.vendorOrders.deliveredAt,
        existingReviewId: schema.productReviews.id,
      })
      .from(schema.orderItems)
      .innerJoin(schema.orders, eq(schema.orderItems.orderId, schema.orders.id))
      .innerJoin(schema.vendorOrders, eq(schema.orderItems.vendorOrderId, schema.vendorOrders.id))
      .leftJoin(
        schema.productReviews,
        eq(schema.productReviews.orderItemId, schema.orderItems.id),
      )
      .where(
        and(
          eq(schema.orderItems.productId, input.productId),
          buildOrderOwnershipFilter(user),
        ),
      )
      .orderBy(desc(schema.orders.createdAt)),
    db
      .select({
        review: schema.productReviews,
        reviewerName: schema.users.name,
        variantLabel: schema.orderItems.variantLabelSnapshot,
        batchCode: schema.orderItems.batchCodeSnapshot,
        vendorName: schema.vendors.businessName,
        vendorVillage: schema.vendors.village,
      })
      .from(schema.productReviews)
      .innerJoin(schema.users, eq(schema.productReviews.userId, schema.users.id))
      .innerJoin(schema.orderItems, eq(schema.productReviews.orderItemId, schema.orderItems.id))
      .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
      .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
      .where(
        and(
          eq(schema.productReviews.productId, input.productId),
          eq(schema.productReviews.userId, user.id),
        ),
      )
      .orderBy(desc(schema.productReviews.createdAt)),
  ]);

  const eligibleItems: EligiblePurchaseItem[] = [];
  let pendingDeliveryCount = 0;
  let alreadyReviewedCount = 0;

  for (const row of purchaseRows) {
    const check = evaluateOrderItemReviewEligibility({
      user,
      targetProductId: input.productId,
      purchase: {
        orderItemId: row.orderItemId,
        productId: row.productId,
        productVendorId: input.productVendorId,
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

    if (check.eligible) {
      eligibleItems.push({
        orderItemId: row.orderItemId,
        orderId: row.orderId,
        orderNumber: row.orderNumber,
        variantLabel: row.variantLabel,
        batchCode: row.batchCode,
        deliveredAt: row.vendorOrderDeliveredAt?.toISOString() ?? null,
        purchasedAt: row.orderCreatedAt.toISOString(),
      });
    } else if (check.code === 'NOT_DELIVERED_YET') {
      pendingDeliveryCount += 1;
    } else if (check.code === 'ALREADY_REVIEWED') {
      alreadyReviewedCount += 1;
    }
  }

  const myReviews: PublicProductReview[] = ownReviewRows.map((row) => ({
    id: row.review.id,
    productId: row.review.productId,
    orderItemId: row.review.orderItemId,
    rating: row.review.rating,
    title: row.review.title,
    body: row.review.body,
    photoUrls: Array.isArray(row.review.photoUrlsJson) ? row.review.photoUrlsJson : [],
    reviewerDisplayName: formatReviewerDisplayName(row.reviewerName),
    reviewerCity: row.review.reviewerCity,
    variantLabel: row.variantLabel,
    batchCode: row.batchCode,
    verifiedPurchase: true,
    helpfulCount: row.review.helpfulCount,
    viewerVotedHelpful: false,
    isOwnReview: true,
    status: row.review.status as ReviewStatus,
    vendorReply: row.review.vendorReply,
    vendorRepliedAt: row.review.vendorRepliedAt?.toISOString() ?? null,
    vendorName: row.vendorName,
    vendorVillage: row.vendorVillage,
    editedAt: row.review.editedAt?.toISOString() ?? null,
    createdAt: row.review.createdAt.toISOString(),
  }));

  let eligibilityCode: ReviewEligibilityCode;
  if (eligibleItems.length > 0) {
    eligibilityCode = 'ELIGIBLE';
  } else if (alreadyReviewedCount > 0 || myReviews.length > 0) {
    eligibilityCode = 'ALL_PURCHASES_REVIEWED';
  } else if (pendingDeliveryCount > 0) {
    eligibilityCode = 'NOT_DELIVERED_YET';
  } else {
    eligibilityCode = 'NO_DELIVERED_PURCHASE';
  }

  return {
    isAuthenticated: true,
    canReview: eligibleItems.length > 0,
    eligibilityCode,
    pendingDeliveryCount,
    eligibleItems,
    myReviews,
  };
}

/**
 * Loads the complete storefront review payload for a PDP or public API call.
 */
export async function getProductReviewsPageData(input: {
  productId: string;
  productVendorId: string;
  sort?: ReviewSortOption;
  rating?: number;
  withPhotosOnly?: boolean;
  page?: number;
  limit?: number;
  currentUser: ReviewEligibilityUser | null;
}): Promise<ProductReviewsResponse> {
  const db = getDb();
  const sort = input.sort ?? 'recent';
  const page = Math.max(1, input.page ?? 1);
  const limit = Math.min(50, Math.max(1, input.limit ?? 10));

  const [allPublishedMeta, viewer] = await Promise.all([
    db
      .select({
        rating: schema.productReviews.rating,
        photoUrlsJson: schema.productReviews.photoUrlsJson,
      })
      .from(schema.productReviews)
      .where(
        and(
          eq(schema.productReviews.productId, input.productId),
          eq(schema.productReviews.status, 'PUBLISHED'),
        ),
      ),
    getViewerProductReviewState({
      productId: input.productId,
      productVendorId: input.productVendorId,
      user: input.currentUser,
    }),
  ]);

  const summary = computeRatingSummary(
    allPublishedMeta.map((row) => ({
      rating: row.rating,
      hasPhotos: Array.isArray(row.photoUrlsJson) && row.photoUrlsJson.length > 0,
    })),
  );

  const filterClauses = [
    eq(schema.productReviews.productId, input.productId),
    eq(schema.productReviews.status, 'PUBLISHED'),
  ];
  if (input.rating && input.rating >= 1 && input.rating <= 5) {
    filterClauses.push(eq(schema.productReviews.rating, input.rating));
  }
  if (input.withPhotosOnly) {
    filterClauses.push(
      sql`jsonb_typeof(${schema.productReviews.photoUrlsJson}) = 'array' AND jsonb_array_length(${schema.productReviews.photoUrlsJson}) > 0`,
    );
  }

  const orderByClauses =
    sort === 'helpful'
      ? [desc(schema.productReviews.helpfulCount), desc(schema.productReviews.createdAt)]
      : sort === 'highest'
        ? [desc(schema.productReviews.rating), desc(schema.productReviews.createdAt)]
        : sort === 'lowest'
          ? [asc(schema.productReviews.rating), desc(schema.productReviews.createdAt)]
          : [desc(schema.productReviews.createdAt)];

  const [[countRow], reviewRows] = await Promise.all([
    db
      .select({ total: sql<number>`COUNT(*)::int` })
      .from(schema.productReviews)
      .where(and(...filterClauses)),
    db
      .select({
        review: schema.productReviews,
        reviewerName: schema.users.name,
        variantLabel: schema.orderItems.variantLabelSnapshot,
        batchCode: schema.orderItems.batchCodeSnapshot,
        vendorName: schema.vendors.businessName,
        vendorVillage: schema.vendors.village,
      })
      .from(schema.productReviews)
      .innerJoin(schema.users, eq(schema.productReviews.userId, schema.users.id))
      .innerJoin(schema.orderItems, eq(schema.productReviews.orderItemId, schema.orderItems.id))
      .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
      .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
      .where(and(...filterClauses))
      .orderBy(...orderByClauses)
      .limit(limit)
      .offset((page - 1) * limit),
  ]);

  let votedSet = new Set<string>();
  if (input.currentUser && reviewRows.length > 0) {
    const voteRows = await db
      .select({ reviewId: schema.productReviewVotes.reviewId })
      .from(schema.productReviewVotes)
      .where(
        and(
          eq(schema.productReviewVotes.userId, input.currentUser.id),
          inArray(
            schema.productReviewVotes.reviewId,
            reviewRows.map((r) => r.review.id),
          ),
        ),
      );
    votedSet = new Set(voteRows.map((v) => v.reviewId));
  }

  const total = Number(countRow?.total ?? 0);
  const reviews: PublicProductReview[] = reviewRows.map((row) => ({
    id: row.review.id,
    productId: row.review.productId,
    orderItemId: row.review.orderItemId,
    rating: row.review.rating,
    title: row.review.title,
    body: row.review.body,
    photoUrls: Array.isArray(row.review.photoUrlsJson) ? row.review.photoUrlsJson : [],
    reviewerDisplayName: formatReviewerDisplayName(row.reviewerName),
    reviewerCity: row.review.reviewerCity,
    variantLabel: row.variantLabel,
    batchCode: row.batchCode,
    verifiedPurchase: true,
    helpfulCount: row.review.helpfulCount,
    viewerVotedHelpful: votedSet.has(row.review.id),
    isOwnReview: input.currentUser?.id === row.review.userId,
    status: row.review.status as ReviewStatus,
    vendorReply: row.review.vendorReply,
    vendorRepliedAt: row.review.vendorRepliedAt?.toISOString() ?? null,
    vendorName: row.vendorName,
    vendorVillage: row.vendorVillage,
    editedAt: row.review.editedAt?.toISOString() ?? null,
    createdAt: row.review.createdAt.toISOString(),
  }));

  return {
    summary,
    reviews,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    viewer,
  };
}

/**
 * Loads delivered unreviewed purchases & past submitted reviews for `/account`.
 */
export async function getCustomerAccountReviewsData(user: ReviewEligibilityUser): Promise<{
  pendingReviewItems: AccountPendingReviewItem[];
  submittedReviews: AccountSubmittedReviewItem[];
}> {
  const db = getDb();

  const [deliveredRows, submittedRows] = await Promise.all([
    db
      .select({
        orderItemId: schema.orderItems.id,
        productId: schema.orderItems.productId,
        variantLabel: schema.orderItems.variantLabelSnapshot,
        batchCode: schema.orderItems.batchCodeSnapshot,
        orderId: schema.orders.id,
        orderNumber: schema.orders.orderNumber,
        orderUserId: schema.orders.userId,
        orderCustomerPhoneE164: schema.orders.customerPhoneE164,
        orderCustomerEmail: schema.orders.customerEmail,
        orderPaymentStatus: schema.orders.paymentStatus,
        orderFulfillmentStatus: schema.orders.fulfillmentStatus,
        vendorOrderPaymentStatus: schema.vendorOrders.paymentStatus,
        vendorOrderFulfillmentStatus: schema.vendorOrders.fulfillmentStatus,
        vendorOrderDeliveredAt: schema.vendorOrders.deliveredAt,
        productSlug: schema.products.slug,
        productTitle: schema.products.title,
        productVendorId: schema.products.vendorId,
        productVillage: schema.products.villageOrigin,
        productImages: schema.products.imageUrlsJson,
        productApproval: schema.products.approvalStatus,
        productDeletedAt: schema.products.deletedAt,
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
      .where(
        and(
          buildOrderOwnershipFilter(user),
          eq(schema.vendorOrders.fulfillmentStatus, 'DELIVERED'),
          isNull(schema.productReviews.id),
        ),
      )
      .orderBy(desc(schema.vendorOrders.deliveredAt), desc(schema.orders.createdAt))
      .limit(20),
    db
      .select({
        review: schema.productReviews,
        productSlug: schema.products.slug,
        productTitle: schema.products.title,
        variantLabel: schema.orderItems.variantLabelSnapshot,
      })
      .from(schema.productReviews)
      .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
      .innerJoin(schema.orderItems, eq(schema.productReviews.orderItemId, schema.orderItems.id))
      .where(eq(schema.productReviews.userId, user.id))
      .orderBy(desc(schema.productReviews.createdAt))
      .limit(20),
  ]);

  const pendingReviewItems: AccountPendingReviewItem[] = [];
  for (const row of deliveredRows) {
    if (row.productApproval !== 'APPROVED' || row.productDeletedAt !== null) continue;
    const check = evaluateOrderItemReviewEligibility({
      user,
      targetProductId: row.productId,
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
    if (!check.eligible) continue;
    pendingReviewItems.push({
      orderItemId: row.orderItemId,
      orderId: row.orderId,
      orderNumber: row.orderNumber,
      productId: row.productId,
      productSlug: row.productSlug,
      productTitle: row.productTitle,
      productImageUrl: Array.isArray(row.productImages) ? (row.productImages[0] ?? null) : null,
      villageOrigin: row.productVillage,
      variantLabel: row.variantLabel,
      batchCode: row.batchCode,
      deliveredAt: row.vendorOrderDeliveredAt?.toISOString() ?? null,
    });
  }

  const submittedReviews: AccountSubmittedReviewItem[] = submittedRows.map((row) => ({
    id: row.review.id,
    productId: row.review.productId,
    productSlug: row.productSlug,
    productTitle: row.productTitle,
    variantLabel: row.variantLabel,
    rating: row.review.rating,
    title: row.review.title,
    body: row.review.body,
    status: row.review.status as ReviewStatus,
    vendorReply: row.review.vendorReply,
    createdAt: row.review.createdAt.toISOString(),
  }));

  return { pendingReviewItems, submittedReviews };
}

/**
 * Admin moderation queue (`reviews:moderate`) with status/rating/search filtering and quarantine photo previews.
 */
export async function getAdminReviewsQueue(filters?: {
  status?: ReviewStatus | 'ALL';
  rating?: number | null;
  searchQuery?: string;
  limit?: number;
}): Promise<{
  items: AdminReviewQueueItem[];
  counts: {
    pending: number;
    published: number;
    hidden: number;
    total: number;
    averagePublishedRating: number;
  };
}> {
  const db = getDb();
  const limit = Math.min(100, Math.max(1, filters?.limit ?? 50));

  const whereClauses = [];
  if (filters?.status && filters.status !== 'ALL') {
    whereClauses.push(eq(schema.productReviews.status, filters.status));
  }
  if (filters?.rating && filters.rating >= 1 && filters.rating <= 5) {
    whereClauses.push(eq(schema.productReviews.rating, filters.rating));
  }
  if (filters?.searchQuery && filters.searchQuery.trim().length > 0) {
    const q = `%${filters.searchQuery.trim()}%`;
    whereClauses.push(
      or(
        sql`${schema.products.title} ILIKE ${q}`,
        sql`${schema.orders.orderNumber} ILIKE ${q}`,
        sql`COALESCE(${schema.productReviews.title}, '') ILIKE ${q}`,
        sql`COALESCE(${schema.productReviews.body}, '') ILIKE ${q}`,
        sql`${schema.users.name} ILIKE ${q}`,
      )!,
    );
  }

  const [statsRows, rows] = await Promise.all([
    db
      .select({
        status: schema.productReviews.status,
        cnt: sql<number>`COUNT(*)::int`,
        sumRating: sql<number>`COALESCE(SUM(${schema.productReviews.rating}), 0)::int`,
      })
      .from(schema.productReviews)
      .groupBy(schema.productReviews.status),
    db
      .select({
        review: schema.productReviews,
        productSlug: schema.products.slug,
        productTitle: schema.products.title,
        vendorName: schema.vendors.businessName,
        orderId: schema.orders.id,
        orderNumber: schema.orders.orderNumber,
        variantLabel: schema.orderItems.variantLabelSnapshot,
        batchCode: schema.orderItems.batchCodeSnapshot,
        reviewerName: schema.users.name,
      })
      .from(schema.productReviews)
      .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
      .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
      .innerJoin(schema.orderItems, eq(schema.productReviews.orderItemId, schema.orderItems.id))
      .innerJoin(schema.orders, eq(schema.orderItems.orderId, schema.orders.id))
      .innerJoin(schema.users, eq(schema.productReviews.userId, schema.users.id))
      .where(whereClauses.length > 0 ? and(...whereClauses) : undefined)
      .orderBy(desc(schema.productReviews.createdAt))
      .limit(limit),
  ]);

  let pending = 0;
  let published = 0;
  let hidden = 0;
  let publishedSum = 0;
  for (const s of statsRows) {
    const cnt = Number(s.cnt ?? 0);
    if (s.status === 'PENDING') pending = cnt;
    else if (s.status === 'PUBLISHED') {
      published = cnt;
      publishedSum = Number(s.sumRating ?? 0);
    } else if (s.status === 'HIDDEN') hidden = cnt;
  }

  // Resolve private quarantine photo preview URLs for moderators inspecting unpromoted review photos
  const allUploadIds = Array.from(
    new Set(
      rows.flatMap((r) =>
        Array.isArray(r.review.photoUploadIdsJson) ? r.review.photoUploadIdsJson : [],
      ),
    ),
  );
  const previewByUploadId = new Map<string, string>();
  if (allUploadIds.length > 0) {
    const uploadRows = await db
      .select({
        id: schema.uploads.id,
        quarantineKey: schema.uploads.quarantineKey,
        status: schema.uploads.status,
      })
      .from(schema.uploads)
      .where(inArray(schema.uploads.id, allUploadIds));

    await Promise.all(
      uploadRows
        .filter((u) => u.status === 'VERIFIED')
        .map(async (u) => {
          try {
            const url = await createPresignedReadUrl(u.quarantineKey);
            previewByUploadId.set(u.id, url);
          } catch {
            // R2 credentials may not be configured in local/dev
          }
        }),
    );
  }

  const items: AdminReviewQueueItem[] = rows.map((row) => {
    const uploadIds = Array.isArray(row.review.photoUploadIdsJson)
      ? row.review.photoUploadIdsJson
      : [];
    const pendingPhotoPreviews = uploadIds
      .map((id) => ({ uploadId: id, previewUrl: previewByUploadId.get(id) ?? '' }))
      .filter((p) => p.previewUrl.length > 0);

    return {
      id: row.review.id,
      productId: row.review.productId,
      productSlug: row.productSlug,
      productTitle: row.productTitle,
      vendorName: row.vendorName,
      orderId: row.orderId,
      orderNumber: row.orderNumber,
      orderItemId: row.review.orderItemId,
      variantLabel: row.variantLabel,
      batchCode: row.batchCode,
      reviewerName: formatReviewerDisplayName(row.reviewerName),
      reviewerCity: row.review.reviewerCity,
      rating: row.review.rating,
      title: row.review.title,
      body: row.review.body,
      photoUrls: Array.isArray(row.review.photoUrlsJson) ? row.review.photoUrlsJson : [],
      pendingPhotoPreviews,
      helpfulCount: row.review.helpfulCount,
      status: row.review.status as ReviewStatus,
      moderationNote: row.review.moderationNote,
      moderatedAt: row.review.moderatedAt?.toISOString() ?? null,
      vendorReply: row.review.vendorReply,
      vendorRepliedAt: row.review.vendorRepliedAt?.toISOString() ?? null,
      editedAt: row.review.editedAt?.toISOString() ?? null,
      createdAt: row.review.createdAt.toISOString(),
    };
  });

  return {
    items,
    counts: {
      pending,
      published,
      hidden,
      total: pending + published + hidden,
      averagePublishedRating:
        published === 0 ? 0 : Math.round((publishedSum * 10) / published) / 10,
    },
  };
}

/**
 * Strictly vendor-scoped published reviews for the logged-in village producer (`/vendor/reviews`).
 */
export async function getVendorProductReviews(vendorId: string): Promise<{
  items: VendorProductReviewItem[];
  averageRating: number;
  totalPublished: number;
  awaitingReplyCount: number;
}> {
  const db = getDb();

  const rows = await db
    .select({
      review: schema.productReviews,
      productSlug: schema.products.slug,
      productTitle: schema.products.title,
      variantLabel: schema.orderItems.variantLabelSnapshot,
      batchCode: schema.orderItems.batchCodeSnapshot,
      reviewerName: schema.users.name,
    })
    .from(schema.productReviews)
    .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
    .innerJoin(schema.orderItems, eq(schema.productReviews.orderItemId, schema.orderItems.id))
    .innerJoin(schema.users, eq(schema.productReviews.userId, schema.users.id))
    .where(
      and(
        eq(schema.products.vendorId, vendorId),
        eq(schema.productReviews.status, 'PUBLISHED'),
      ),
    )
    .orderBy(desc(schema.productReviews.createdAt))
    .limit(60);

  const items: VendorProductReviewItem[] = rows.map((row) => ({
    id: row.review.id,
    productId: row.review.productId,
    productSlug: row.productSlug,
    productTitle: row.productTitle,
    variantLabel: row.variantLabel,
    batchCode: row.batchCode,
    reviewerDisplayName: formatReviewerDisplayName(row.reviewerName),
    reviewerCity: row.review.reviewerCity,
    rating: row.review.rating,
    title: row.review.title,
    body: row.review.body,
    photoUrls: Array.isArray(row.review.photoUrlsJson) ? row.review.photoUrlsJson : [],
    helpfulCount: row.review.helpfulCount,
    vendorReply: row.review.vendorReply,
    vendorRepliedAt: row.review.vendorRepliedAt?.toISOString() ?? null,
    createdAt: row.review.createdAt.toISOString(),
  }));

  const sumRating = items.reduce((s, r) => s + r.rating, 0);
  const awaitingReplyCount = items.filter((r) => !r.vendorReply).length;

  return {
    items,
    averageRating: items.length === 0 ? 0 : Math.round((sumRating * 10) / items.length) / 10,
    totalPublished: items.length,
    awaitingReplyCount,
  };
}
