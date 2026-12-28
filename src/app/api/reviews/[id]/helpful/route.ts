import { and, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST /api/reviews/[id]/helpful
 * Toggles a single deduplicated helpful vote for an authenticated user on a PUBLISHED review.
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json(
      { error: 'Please sign in to mark a review as helpful.' },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'Invalid review ID' }, { status: 400 });
  }

  const rl = await checkSlidingLimit({
    prefix: 'reviews:helpful',
    identifier: session.user.id,
    requests: 30,
    window: '10 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: rl.unavailable ? 'Service temporarily unavailable.' : 'Too many votes. Please slow down.' },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const db = getDb();
  const outcome = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM public.product_reviews WHERE id = ${id} FOR UPDATE`);

    const [review] = await tx
      .select({
        id: schema.productReviews.id,
        userId: schema.productReviews.userId,
        status: schema.productReviews.status,
      })
      .from(schema.productReviews)
      .where(eq(schema.productReviews.id, id))
      .limit(1);

    if (!review || review.status !== 'PUBLISHED') {
      return { ok: false as const, status: 404, error: 'Published review not found' };
    }

    if (review.userId === session.user.id) {
      return {
        ok: false as const,
        status: 400,
        code: 'CANNOT_VOTE_OWN_REVIEW',
        error: 'You cannot vote on your own review.',
      };
    }

    const [existingVote] = await tx
      .select({ reviewId: schema.productReviewVotes.reviewId })
      .from(schema.productReviewVotes)
      .where(
        and(
          eq(schema.productReviewVotes.reviewId, id),
          eq(schema.productReviewVotes.userId, session.user.id),
        ),
      )
      .limit(1);

    let voted: boolean;
    if (existingVote) {
      await tx
        .delete(schema.productReviewVotes)
        .where(
          and(
            eq(schema.productReviewVotes.reviewId, id),
            eq(schema.productReviewVotes.userId, session.user.id),
          ),
        );
      voted = false;
    } else {
      await tx.insert(schema.productReviewVotes).values({
        reviewId: id,
        userId: session.user.id,
      });
      voted = true;
    }

    const [countRow] = await tx
      .select({ cnt: sql<number>`COUNT(*)::int` })
      .from(schema.productReviewVotes)
      .where(eq(schema.productReviewVotes.reviewId, id));

    const helpfulCount = Number(countRow?.cnt ?? 0);
    await tx
      .update(schema.productReviews)
      .set({ helpfulCount })
      .where(eq(schema.productReviews.id, id));

    return { ok: true as const, voted, helpfulCount };
  });

  if (!outcome.ok) {
    return NextResponse.json(
      { error: outcome.error, code: 'code' in outcome ? outcome.code : undefined },
      { status: outcome.status },
    );
  }

  return NextResponse.json({
    ok: true,
    review_id: id,
    voted: outcome.voted,
    helpful_count: outcome.helpfulCount,
  });
}
