import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { checkSlidingLimit } from '@/lib/security/rate-limit';
import {
  createQuarantinePresignedUploadUrl,
  type UploadPurpose,
} from '@/lib/storage/r2';

export const dynamic = 'force-dynamic';

const presignSchema = z.object({
  purpose: z.enum(['product_photo', 'claim_photo', 'review_photo', 'vendor_kyc', 'lab_report']),
  content_type: z.string().min(3).max(80),
  content_length: z.number().int().positive(),
  product_slug: z.string().max(120).optional(),
  asset_action: z.string().max(64).optional(),
  original_filename: z.string().max(180).optional(),
});

/**
 * S8: Creates a private quarantine presigned PUT URL and persists an owner-bound `uploads` row.
 */
export async function POST(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = presignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid upload request' }, { status: 400 });
  }

  const purpose = parsed.data.purpose as UploadPurpose;
  if (
    (purpose === 'product_photo' || purpose === 'vendor_kyc' || purpose === 'lab_report') &&
    !session.permissions.has('media:manage') &&
    !session.permissions.has('products:write') &&
    !session.permissions.has('vendors:manage')
  ) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (purpose === 'review_photo') {
    const rl = await checkSlidingLimit({
      prefix: 'upload:review-photo',
      identifier: session.user.id,
      requests: 12,
      window: '15 m',
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: rl.unavailable ? 'Upload service temporarily unavailable.' : 'Too many photo uploads. Please wait a few minutes.' },
        { status: rl.unavailable ? 503 : 429 },
      );
    }
  }

  try {
    const { uploadUrl, quarantineKey } = await createQuarantinePresignedUploadUrl({
      purpose,
      contentType: parsed.data.content_type,
      contentLength: parsed.data.content_length,
      productSlug: parsed.data.product_slug,
      assetAction: parsed.data.asset_action,
      originalFilename: parsed.data.original_filename,
    });

    const db = getDb();
    const [record] = await db
      .insert(schema.uploads)
      .values({
        ownerUserId: session.user.id,
        vendorId: session.user.vendorId,
        purpose,
        quarantineKey,
        mimeType: parsed.data.content_type,
        sizeBytes: parsed.data.content_length,
        status: 'PENDING_UPLOAD',
      })
      .returning({ id: schema.uploads.id, quarantineKey: schema.uploads.quarantineKey });

    return NextResponse.json({
      upload_id: record!.id,
      quarantine_key: record!.quarantineKey,
      upload_url: uploadUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'UPLOAD_PRESIGN_FAILED';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
