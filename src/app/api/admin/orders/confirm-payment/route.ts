import { NextResponse } from 'next/server';
import { confirmManualOrderPayment } from '@/lib/admin/order-ops';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const result = await confirmManualOrderPayment(body);

  if (!result.ok) {
    const status =
      result.code === 'UNAUTHORIZED'
        ? 401
        : result.code === 'FORBIDDEN'
          ? 403
          : result.code === 'VALIDATION_ERROR'
            ? 400
            : result.code === 'ORDER_NOT_FOUND'
              ? 404
              : result.code === 'DUPLICATE_UTR'
                ? 409
                : 422;
    return NextResponse.json({ error: result.error, code: result.code }, { status });
  }

  return NextResponse.json({ ok: true, ...result.data });
}
