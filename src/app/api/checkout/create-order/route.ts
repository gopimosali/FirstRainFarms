import { NextResponse } from 'next/server';
import { getFreshSessionWithPermissions, signGuestCookieValue } from '@/lib/auth/guards';
import { createOrderInputSchema, createPrepaidOrder } from '@/lib/checkout/engine';
import { getGuestCookieSecrets, isProdRuntime } from '@/lib/env';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  const rl = await checkSlidingLimit({
    prefix: 'checkout:create',
    identifier: ip,
    requests: 20,
    window: '10 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: rl.unavailable
          ? 'Checkout rate-limiting service is temporarily unavailable. Please try again shortly.'
          : 'Too many checkout attempts. Please wait.',
        code: rl.reason,
      },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = createOrderInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') },
      { status: 400 },
    );
  }

  try {
    const session = await getFreshSessionWithPermissions().catch(() => null);
    const result = await createPrepaidOrder(parsed.data, session?.user?.id ?? null);

    const res = NextResponse.json(result, { status: 201 });
    // Sign short-lived HttpOnly guest order cookie so order-success polling works safely without login
    const secrets = getGuestCookieSecrets();
    const signedOrderCookie = signGuestCookieValue(result.order_id, secrets.current, {
      ttlSeconds: 60 * 60 * 24 * 7,
    });
    res.cookies.set('frf_guest_order', signedOrderCookie, {
      httpOnly: true,
      secure: isProdRuntime(),
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'CHECKOUT_FAILED';
    if (message === 'EXISTING_ACCOUNT_LOGIN_REQUIRED') {
      return NextResponse.json(
        {
          error:
            'An account already exists with this mobile number or email. Please sign in first to continue — your cart is saved.',
          code: 'EXISTING_ACCOUNT_LOGIN_REQUIRED',
          login_url: '/login?next=/checkout',
        },
        { status: 409 },
      );
    }
    const status = message.startsWith('ORDER_IDEMPOTENCY_CLOSED')
      ? 409
      : message.startsWith('OUT_OF_STOCK') ||
          message.startsWith('CONCURRENT_OUT_OF_STOCK') ||
          message.startsWith('INVALID_') ||
          message.startsWith('COUPON_') ||
          message.startsWith('EXPORT_') ||
          message.startsWith('PINCODE_') ||
          message.startsWith('LOCAL_FRESH_') ||
          message.startsWith('PRODUCT_UNAVAILABLE') ||
          message.startsWith('SEASONAL_WINDOW_CLOSED') ||
          message.startsWith('MTO_') ||
          message.startsWith('CONCURRENT_MTO_') ||
          message.startsWith('UNSUPPORTED_EXPORT_COUNTRY') ||
          message.startsWith('NO_OPEN_WEEKLY_EXPORT_BATCH') ||
          message.startsWith('AUTH_REQUIRED_') ||
          message.startsWith('PAYMENT_METHOD_UNAVAILABLE') ||
          message.startsWith('NO_PAYMENT_METHODS_ENABLED')
        ? 422
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
