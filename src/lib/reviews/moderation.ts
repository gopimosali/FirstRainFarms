import { eq, inArray } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { headers } from 'next/headers';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { promoteQuarantineObjectToPublic } from '@/lib/storage/r2';
import { moderateReviewSchema } from './validation';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ModerationServiceResult =
  | {
      ok: true;
      data: {
        id: string;
        status: 'PENDING' | 'PUBLISHED' | 'HIDDEN';
        photoUrls: string[];
        moderationNote: string | null;
      };
    }
  | { ok: false; status: number; code: string; error: string };

/**
 * Platform-only review moderation workflow (`reviews:moderate`).
 * Promotes verified customer review photos from private R2 quarantine to the public CDN bucket
 * OUTSIDE the database transaction so DB connections are never held across R2 HTTP calls.
 */
export async function executeReviewModeration(input: {
  reviewId: string;
  rawPayload: unknown;
}): Promise<ModerationServiceResult> {
  // Always enforce auth/permission BEFORE Zod validation (401/403, never 400)
  let session;
  try {
    session = await requirePermission('reviews:moderate');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return {
      ok: false,
      status: code === 'UNAUTHORIZED' ? 401 : 403,
      code,
      error: code === 'UNAUTHORIZED' ? 'Authentication required' : 'Forbidden',
    };
  }

  if (!UUID_RE.test(input.reviewId)) {
    return { ok: false, status: 400, code: 'INVALID_ID', error: 'Invalid review ID' };
  }

  const parsed = moderateReviewSchema.safeParse(input.rawPayload);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Invalid moderation payload',
    };
  }

  const db = getDb();
  const [existing] = await db
    .select({
      review: schema.productReviews,
      productSlug: schema.products.slug,
    })
    .from(schema.productReviews)
    .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
    .where(eq(schema.productReviews.id, input.reviewId))
    .limit(1);

  if (!existing) {
    return { ok: false, status: 404, code: 'REVIEW_NOT_FOUND', error: 'Review not found' };
  }

  // Promote verified quarantine photos to public CDN outside DB tx when publishing
  const promotedUpdates: Array<{
    uploadId: string;
    publicKey: string;
    publicUrl: string | null;
    sha256Hex: string;
  }> = [];
  const nextPhotoUrls = new Set<string>(
    Array.isArray(existing.review.photoUrlsJson) ? existing.review.photoUrlsJson : [],
  );

  const uploadIds = Array.isArray(existing.review.photoUploadIdsJson)
    ? existing.review.photoUploadIdsJson
    : [];

  if (parsed.data.status === 'PUBLISHED' && uploadIds.length > 0) {
    const uploadRows = await db
      .select()
      .from(schema.uploads)
      .where(inArray(schema.uploads.id, uploadIds));

    for (const upload of uploadRows) {
      if (upload.purpose !== 'review_photo') continue;
      if (upload.status === 'PROMOTED' && upload.publicKey) {
        const cdnBase = process.env.R2_PUBLIC_CDN_URL?.replace(/\/$/, '');
        if (cdnBase) nextPhotoUrls.add(`${cdnBase}/${upload.publicKey}`);
        continue;
      }
      if (upload.status === 'VERIFIED') {
        try {
          const promoted = await promoteQuarantineObjectToPublic({
            quarantineKey: upload.quarantineKey,
            purpose: 'review_photo',
            expectedMime: upload.mimeType,
          });
          promotedUpdates.push({
            uploadId: upload.id,
            publicKey: promoted.publicKey,
            publicUrl: promoted.publicUrl,
            sha256Hex: promoted.sha256Hex,
          });
          if (promoted.publicUrl) {
            nextPhotoUrls.add(promoted.publicUrl);
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : 'PHOTO_PROMOTION_FAILED';
          if (message === 'MAGIC_BYTE_VERIFICATION_FAILED') {
            return {
              ok: false,
              status: 422,
              code: message,
              error: 'A customer photo failed magic-byte verification and cannot be published.',
            };
          }
          // If R2 credentials are unavailable in local/dev, keep existing URLs without crashing
        }
      }
    }
  }

  const reqHeaders = await headers();
  const ipAddress =
    reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    reqHeaders.get('x-real-ip') ??
    null;

  const finalPhotoUrls = Array.from(nextPhotoUrls);
  const now = new Date();

  await db.transaction(async (tx) => {
    for (const promo of promotedUpdates) {
      await tx
        .update(schema.uploads)
        .set({
          publicKey: promo.publicKey,
          sha256Hex: promo.sha256Hex,
          status: 'PROMOTED',
          promotedAt: now,
        })
        .where(eq(schema.uploads.id, promo.uploadId));
    }

    const updateSet: Partial<typeof schema.productReviews.$inferInsert> = {
      status: parsed.data.status,
      photoUrlsJson: finalPhotoUrls,
      moderatedBy: session.user.id,
      moderatedAt: now,
      moderationNote: parsed.data.moderation_note ?? existing.review.moderationNote,
      updatedAt: now,
    };

    if (parsed.data.clear_vendor_reply) {
      updateSet.vendorReply = null;
      updateSet.vendorRepliedAt = null;
      updateSet.vendorRepliedBy = null;
    }

    await tx
      .update(schema.productReviews)
      .set(updateSet)
      .where(eq(schema.productReviews.id, existing.review.id));

    await tx.insert(schema.auditLogs).values({
      actorUserId: session.user.id,
      action: 'REVIEW_MODERATED',
      entityType: 'REVIEW',
      entityId: existing.review.id,
      beforeJson: {
        status: existing.review.status,
        moderation_note: existing.review.moderationNote,
        had_vendor_reply: Boolean(existing.review.vendorReply),
      },
      afterJson: {
        status: parsed.data.status,
        moderation_note: updateSet.moderationNote ?? null,
        promoted_photos_count: promotedUpdates.length,
        cleared_vendor_reply: parsed.data.clear_vendor_reply,
      },
      ipAddress,
    });
  });

  revalidateTag('reviews', 'max');
  revalidateTag('catalog', 'max');
  revalidatePath(`/products/${existing.productSlug}`);
  revalidatePath('/admin/reviews');
  revalidatePath('/admin/marketing');
  revalidatePath('/vendor/reviews');

  return {
    ok: true,
    data: {
      id: existing.review.id,
      status: parsed.data.status,
      photoUrls: finalPhotoUrls,
      moderationNote: parsed.data.moderation_note ?? existing.review.moderationNote,
    },
  };
}
