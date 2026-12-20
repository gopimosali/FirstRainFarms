import { NextResponse } from 'next/server';
import { issueOrderRefund } from '@/lib/checkout/refunds';

export const dynamic = 'force-dynamic';

/**
 * Guarded Admin Refund endpoint:
 * Enforces `orders:refund` permission + fresh step-up authentication inside `issueOrderRefund`.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const result = await issueOrderRefund(body);

  if (!result.ok) {
    const status =
      result.code === 'UNAUTHORIZED'
        ? 401
        : result.code === 'FORBIDDEN' || result.code === 'STEP_UP_AUTH_REQUIRED'
          ? 403
          : result.code === 'VALIDATION_ERROR'
            ? 400
            : result.code === 'ORDER_NOT_FOUND'
              ? 404
              : result.code === 'RAZORPAY_REFUND_FAILED'
                ? 502
                : 422;
    return NextResponse.json({ error: result.error, code: result.code }, { status });
  }

  return NextResponse.json({ ok: true, refund: result.data }, { status: 200 });
}
