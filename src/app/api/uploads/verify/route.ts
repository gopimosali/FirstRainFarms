import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import {
  promoteQuarantineObjectToPublic,
  verifyPrivateQuarantineObject,
} from '@/lib/storage/r2';

export const dynamic = 'force-dynamic';

const verifyUploadSchema = z.object({
  upload_id: z.string().uuid(),
  promote_to_public: z.boolean().default(false),
});

/**
 * S8: Verifies uploaded file magic bytes + SHA-256 in private quarantine, enforces owner binding,
 * and promotes `product_photo` / `lab_report` to the public CDN bucket ONLY when authorized.
 */
export async function POST(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = verifyUploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid upload verification payload' }, { status: 400 });
  }

  const db = getDb();
  const [upload] = await db
    .select()
    .from(schema.uploads)
    .where(eq(schema.uploads.id, parsed.data.upload_id))
    .limit(1);

  if (!upload) {
    return NextResponse.json({ error: 'Upload not found' }, { status: 404 });
  }

  const isCatalogModerator =
    !session.user.vendorId &&
    (session.permissions.has('products:approve') || session.permissions.has('vendors:manage'));
  const isReviewModerator =
    !session.user.vendorId && session.permissions.has('reviews:moderate');
  const canModerateThisUpload =
    upload.purpose === 'review_photo' ? isReviewModerator : isCatalogModerator;

  if (upload.ownerUserId !== session.user.id && !canModerateThisUpload) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const wantsPublicPromotion =
    parsed.data.promote_to_public &&
    (upload.purpose === 'product_photo' ||
      upload.purpose === 'review_photo' ||
      upload.purpose === 'lab_report');

  if (wantsPublicPromotion && !canModerateThisUpload) {
    return NextResponse.json(
      { error: 'Moderation approval permission required to promote uploads to public CDN.' },
      { status: 403 },
    );
  }

  try {
    if (wantsPublicPromotion) {
      const promoted = await promoteQuarantineObjectToPublic({
        quarantineKey: upload.quarantineKey,
        purpose: upload.purpose as 'product_photo' | 'review_photo' | 'lab_report',
        expectedMime: upload.mimeType,
      });

      await db
        .update(schema.uploads)
        .set({
          publicKey: promoted.publicKey,
          sha256Hex: promoted.sha256Hex,
          status: 'PROMOTED',
          verifiedAt: upload.verifiedAt ?? new Date(),
          promotedAt: new Date(),
        })
        .where(eq(schema.uploads.id, upload.id));

      return NextResponse.json({
        ok: true,
        status: 'PROMOTED',
        public_key: promoted.publicKey,
        public_url: promoted.publicUrl,
        sha256_hex: promoted.sha256Hex,
      });
    }

    const verified = await verifyPrivateQuarantineObject({
      quarantineKey: upload.quarantineKey,
      expectedMime: upload.mimeType,
    });

    await db
      .update(schema.uploads)
      .set({
        sha256Hex: verified.sha256Hex,
        status: 'VERIFIED',
        verifiedAt: new Date(),
      })
      .where(eq(schema.uploads.id, upload.id));

    return NextResponse.json({
      ok: true,
      status: 'VERIFIED',
      quarantine_key: upload.quarantineKey,
      sha256_hex: verified.sha256Hex,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'UPLOAD_VERIFICATION_FAILED';
    if (message === 'MAGIC_BYTE_VERIFICATION_FAILED') {
      await db
        .update(schema.uploads)
        .set({ status: 'REJECTED' })
        .where(eq(schema.uploads.id, upload.id));
      return NextResponse.json(
        { error: 'File content does not match declared MIME type.', code: message },
        { status: 422 },
      );
    }
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
