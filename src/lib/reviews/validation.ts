import { z } from 'zod';

export const REVIEW_SORT_VALUES = ['recent', 'helpful', 'highest', 'lowest'] as const;
export const REVIEW_STATUS_VALUES = ['PENDING', 'PUBLISHED', 'HIDDEN'] as const;
export const MAX_REVIEW_PHOTOS = 3;

export function normalizeReviewText(input: string | null | undefined): string | null {
  if (!input) return null;
  const cleaned = input
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Formats a customer's name into a privacy-safe public display label (e.g., "Priya Sharma" -> "Priya S.")
 * so public product pages never expose full legal names, emails, or phone numbers.
 */
export function formatReviewerDisplayName(rawName: string | null | undefined): string {
  const raw = (rawName ?? '').trim();
  if (!raw) return 'Verified Buyer';
  // Never leak email addresses or phone numbers accidentally stored as name
  if (raw.includes('@') || /^\+?\d[\d\s-]{6,}$/.test(raw)) {
    return 'Verified Buyer';
  }
  const cleaned = raw
    .replace(/[^\p{L}\p{N}\s.'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Verified Buyer';
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length === 1) {
    return parts[0]!.slice(0, 24);
  }
  const first = parts[0]!.slice(0, 24);
  const lastInitial = parts[parts.length - 1]![0]?.toUpperCase();
  return lastInitial ? `${first} ${lastInitial}.` : first;
}

export const createReviewSchema = z.object({
  product_id: z.string().uuid('Invalid product ID'),
  order_item_id: z.string().uuid('Select a delivered order item to review'),
  rating: z.coerce.number().int().min(1, 'Rating must be between 1 and 5').max(5, 'Rating must be between 1 and 5'),
  title: z
    .string()
    .trim()
    .max(150, 'Title must be 150 characters or fewer')
    .optional()
    .transform((v) => normalizeReviewText(v)),
  body: z
    .string()
    .trim()
    .max(2000, 'Review must be 2,000 characters or fewer')
    .optional()
    .transform((v) => normalizeReviewText(v)),
  photo_upload_ids: z
    .array(z.string().uuid())
    .max(MAX_REVIEW_PHOTOS, `You can attach up to ${MAX_REVIEW_PHOTOS} photos`)
    .optional()
    .default([]),
});

export const updateReviewSchema = z.object({
  rating: z.coerce.number().int().min(1, 'Rating must be between 1 and 5').max(5, 'Rating must be between 1 and 5'),
  title: z
    .string()
    .trim()
    .max(150, 'Title must be 150 characters or fewer')
    .optional()
    .transform((v) => normalizeReviewText(v)),
  body: z
    .string()
    .trim()
    .max(2000, 'Review must be 2,000 characters or fewer')
    .optional()
    .transform((v) => normalizeReviewText(v)),
});

export const moderateReviewSchema = z.object({
  status: z.enum(REVIEW_STATUS_VALUES),
  moderation_note: z
    .string()
    .trim()
    .max(300, 'Moderation note must be 300 characters or fewer')
    .optional()
    .transform((v) => normalizeReviewText(v)),
  clear_vendor_reply: z.boolean().optional().default(false),
});

export const vendorReplySchema = z.object({
  vendor_reply: z
    .string()
    .trim()
    .min(5, 'Reply must be at least 5 characters')
    .max(1000, 'Reply must be 1,000 characters or fewer')
    .transform((v) => normalizeReviewText(v) ?? ''),
});

export const productReviewsQuerySchema = z.object({
  sort: z.enum(REVIEW_SORT_VALUES).default('recent'),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  with_photos: z
    .union([z.boolean(), z.literal('true'), z.literal('false'), z.literal('1'), z.literal('0')])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1'),
  page: z.coerce.number().int().min(1).max(100).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
