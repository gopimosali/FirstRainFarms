import { eq, sql } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { updateReviewSchema } from '@/lib/reviews/validation';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * PATCH /api/reviews/[id]
 * Allows the original verified buyer to edit their own review.
 * Edits automatically reset status to PENDING so updated content is re-moderated before publication.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'Invalid review ID' }, { status: 400 });
  }

  const rl = await checkSlidingLimit({
    prefix: 'reviews:edit',
    identifier: session.user.id,
    requests: 10,
    window: '1 h',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: rl.unavailable
          ? 'Review service is temporarily unavailable.'
          : 'Too many review edits. Please try again later.',
      },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = updateReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid review update payload' },
      { status: 400 },
    );
  }

  const db = getDb();
  const outcome = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM public.product_reviews WHERE id = ${id} FOR UPDATE`);

    const [row] = await tx
      .select({
        review: schema.productReviews,
        productSlug: schema.products.slug,
      })
      .from(schema.productReviews)
      .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
      .where(eq(schema.productReviews.id, id))
      .limit(1);

    if (!row) {
      return { ok: false as const, status: 404, error: 'Review not found' };
    }

    if (row.review.userId !== session.user.id) {
      return {
        ok: false as const,
        status: 403,
        error: 'You can only edit your own verified reviews.',
      };
    }

    const now = new Date();
    const [updated] = await tx
      .update(schema.productReviews)
      .set({
        rating: parsed.data.rating,
        title: parsed.data.title,
        body: parsed.data.body,
        status: 'PENDING',
        editedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.productReviews.id, id))
      .returning();

    return {
      ok: true as const,
      wasPublished: row.review.status === 'PUBLISHED',
      productSlug: row.productSlug,
      review: {
        id: updated!.id,
        rating: updated!.rating,
        title: updated!.title,
        body: updated!.body,
        status: updated!.status,
        edited_at: updated!.editedAt?.toISOString() ?? null,
      },
    };
  });

  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }

  if (outcome.wasPublished) {
    revalidateTag('reviews', 'max');
    revalidateTag('catalog', 'max');
  }
  revalidatePath(`/products/${outcome.productSlug}`);
  revalidatePath('/account');
  revalidatePath('/admin/reviews');
  revalidatePath('/admin/marketing');

  return NextResponse.json({
    ok: true,
    review: outcome.review,
    message: 'Your updated review has been submitted for moderation.',
  });
}
