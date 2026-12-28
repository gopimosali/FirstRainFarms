import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { requireVendorScope } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { vendorReplySchema } from '@/lib/reviews/validation';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST /api/vendor/reviews/[id]/reply
 * Strictly vendor-scoped (`products:write` + `vendor_id`) producer reply on PUBLISHED reviews
 * belonging to the vendor's own products. Vendors can NEVER moderate/hide reviews.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  // Always enforce auth/vendor scope BEFORE validation (401/403, never 400)
  let session;
  let vendorId: string;
  try {
    const scoped = await requireVendorScope('products:write');
    session = scoped.session;
    vendorId = scoped.vendorId;
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return NextResponse.json(
      { error: code === 'UNAUTHORIZED' ? 'Authentication required' : 'Forbidden', code },
      { status: code === 'UNAUTHORIZED' ? 401 : 403 },
    );
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'Invalid review ID' }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = vendorReplySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid reply content' },
      { status: 400 },
    );
  }

  const reqHeaders = await headers();
  const ipAddress =
    reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    reqHeaders.get('x-real-ip') ??
    null;

  const db = getDb();
  const outcome = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        reviewId: schema.productReviews.id,
        previousReply: schema.productReviews.vendorReply,
        productSlug: schema.products.slug,
      })
      .from(schema.productReviews)
      .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
      .where(
        and(
          eq(schema.productReviews.id, id),
          eq(schema.products.vendorId, vendorId),
          eq(schema.productReviews.status, 'PUBLISHED'),
        ),
      )
      .limit(1);

    if (!row) {
      return {
        ok: false as const,
        status: 404,
        error: 'Published review not found for your farm products.',
      };
    }

    const now = new Date();
    await tx
      .update(schema.productReviews)
      .set({
        vendorReply: parsed.data.vendor_reply,
        vendorRepliedAt: now,
        vendorRepliedBy: session.user.id,
        updatedAt: now,
      })
      .where(eq(schema.productReviews.id, row.reviewId));

    await tx.insert(schema.auditLogs).values({
      actorUserId: session.user.id,
      action: 'VENDOR_REVIEW_REPLIED',
      entityType: 'REVIEW',
      entityId: row.reviewId,
      beforeJson: { vendor_reply: row.previousReply },
      afterJson: { vendor_reply: parsed.data.vendor_reply, vendor_id: vendorId },
      ipAddress,
    });

    return {
      ok: true as const,
      productSlug: row.productSlug,
      repliedAt: now.toISOString(),
    };
  });

  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }

  revalidatePath(`/products/${outcome.productSlug}`);
  revalidatePath('/vendor/reviews');
  revalidatePath('/admin/reviews');

  return NextResponse.json({
    ok: true,
    review_id: id,
    vendor_reply: parsed.data.vendor_reply,
    vendor_replied_at: outcome.repliedAt,
  });
}
