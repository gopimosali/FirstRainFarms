import { NextResponse } from 'next/server';
import { dispatchOrderManually } from '@/lib/admin/order-ops';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const result = await dispatchOrderManually(body);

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
              : 422;
    return NextResponse.json({ error: result.error, code: result.code }, { status });
  }

  return NextResponse.json({ ok: true, ...result.data });
}
