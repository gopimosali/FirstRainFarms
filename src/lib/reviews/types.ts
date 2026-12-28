export type ReviewStatus = 'PENDING' | 'PUBLISHED' | 'HIDDEN';

export type ReviewSortOption = 'recent' | 'helpful' | 'highest' | 'lowest';

export type ReviewEligibilityCode =
  | 'ELIGIBLE'
  | 'SIGN_IN_REQUIRED'
  | 'SELF_REVIEW_FORBIDDEN'
  | 'NOT_ORDER_OWNER'
  | 'PRODUCT_MISMATCH'
  | 'PAYMENT_NOT_CONFIRMED'
  | 'ORDER_CANCELLED_OR_RTO'
  | 'NOT_DELIVERED_YET'
  | 'ALREADY_REVIEWED'
  | 'NO_DELIVERED_PURCHASE'
  | 'ALL_PURCHASES_REVIEWED';

export interface ProductRatingBadge {
  averageRating: number; // 1 decimal (e.g. 4.8)
  reviewCount: number;
}

export interface RatingHistogramBucket {
  star: 5 | 4 | 3 | 2 | 1;
  count: number;
  percentage: number; // integer 0..100
}

export interface ProductRatingSummary {
  averageRating: number;
  totalReviews: number;
  verifiedCount: number;
  withPhotosCount: number;
  histogram: RatingHistogramBucket[];
}

export interface PublicProductReview {
  id: string;
  productId: string;
  orderItemId: string;
  rating: number;
  title: string | null;
  body: string | null;
  photoUrls: string[];
  reviewerDisplayName: string;
  reviewerCity: string | null;
  variantLabel: string;
  batchCode: string | null;
  verifiedPurchase: true;
  helpfulCount: number;
  viewerVotedHelpful: boolean;
  isOwnReview: boolean;
  status: ReviewStatus;
  vendorReply: string | null;
  vendorRepliedAt: string | null;
  vendorName: string;
  vendorVillage: string;
  editedAt: string | null;
  createdAt: string;
}

export interface EligiblePurchaseItem {
  orderItemId: string;
  orderId: string;
  orderNumber: string;
  variantLabel: string;
  batchCode: string | null;
  deliveredAt: string | null;
  purchasedAt: string;
}

export interface ViewerProductReviewState {
  isAuthenticated: boolean;
  canReview: boolean;
  eligibilityCode: ReviewEligibilityCode;
  pendingDeliveryCount: number;
  eligibleItems: EligiblePurchaseItem[];
  myReviews: PublicProductReview[];
}

export interface ProductReviewsResponse {
  summary: ProductRatingSummary;
  reviews: PublicProductReview[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  viewer: ViewerProductReviewState;
}

export interface AccountPendingReviewItem {
  orderItemId: string;
  orderId: string;
  orderNumber: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  productImageUrl: string | null;
  villageOrigin: string;
  variantLabel: string;
  batchCode: string | null;
  deliveredAt: string | null;
}

export interface AccountSubmittedReviewItem {
  id: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  variantLabel: string;
  rating: number;
  title: string | null;
  body: string | null;
  status: ReviewStatus;
  vendorReply: string | null;
  createdAt: string;
}

export interface AdminReviewQueueItem {
  id: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  vendorName: string;
  orderId: string;
  orderNumber: string;
  orderItemId: string;
  variantLabel: string;
  batchCode: string | null;
  reviewerName: string;
  reviewerCity: string | null;
  rating: number;
  title: string | null;
  body: string | null;
  photoUrls: string[];
  pendingPhotoPreviews: Array<{ uploadId: string; previewUrl: string }>;
  helpfulCount: number;
  status: ReviewStatus;
  moderationNote: string | null;
  moderatedAt: string | null;
  vendorReply: string | null;
  vendorRepliedAt: string | null;
  editedAt: string | null;
  createdAt: string;
}

export interface VendorProductReviewItem {
  id: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  variantLabel: string;
  batchCode: string | null;
  reviewerDisplayName: string;
  reviewerCity: string | null;
  rating: number;
  title: string | null;
  body: string | null;
  photoUrls: string[];
  helpfulCount: number;
  vendorReply: string | null;
  vendorRepliedAt: string | null;
  createdAt: string;
}
