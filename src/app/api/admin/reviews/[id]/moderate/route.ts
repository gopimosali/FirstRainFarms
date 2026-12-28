import { NextResponse } from 'next/server';
import { executeReviewModeration } from '@/lib/reviews/moderation';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/reviews/[id]/moderate
 * Platform-only (`reviews:moderate`) review status moderation, photo promotion, and audit logging.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = await request.json().catch(() => null);

  const result = await executeReviewModeration({
    reviewId: id,
    rawPayload: body,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, code: result.code },
      { status: result.status },
    );
  }

  return NextResponse.json({
    ok: true,
    review: result.data,
  });
}
