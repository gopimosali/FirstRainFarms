import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFreshSessionWithPermissions, verifyGuestCookieValue } from '@/lib/auth/guards';
import {
  fetchRazorpayPaymentFromApi,
  finalizeCapturedRazorpayPaymentInTx,
  verifyRazorpayCheckoutSignature,
} from '@/lib/checkout/razorpay-capture';
import { getDb, schema } from '@/lib/db';
import { getEnv, getGuestCookieSecrets } from '@/lib/env';
import { scheduleOutboxFlush } from '@/lib/notifications/outbox-dispatcher';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const verifyRazorpaySchema = z.object({
  order_id: z.string().uuid(),
  razorpay_order_id: z.string().trim().min(5).max(80),
  razorpay_payment_id: z.string().trim().min(5).max(80),
  razorpay_signature: z.string().trim().min(10).max(200),
});

/**
 * Tamper-proof instant post-checkout verification for Razorpay:
 * - Never trusts browser callbacks: verifies BOTH HMAC-SHA256 checkout signature AND
 *   Razorpay's authoritative server API (`GET /v1/payments/{id}`) outside the DB transaction.
 * - Shares `finalizeCapturedRazorpayPaymentInTx` (`SELECT ... FOR UPDATE`) with the Razorpay
 *   webhook so whichever arrives first commits stock + issues the GST invoice once cleanly.
 */
export async function POST(request: Request) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  const rl = await checkSlidingLimit({
    prefix: 'checkout:verify-rzp',
    identifier: ip,
    requests: 20,
    window: '10 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many verification attempts. Please wait a moment.' },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  // Enforce caller identity BEFORE body validation
  const session = await getFreshSessionWithPermissions().catch(() => null);
  const cookieStore = await cookies();
  const guestRaw = cookieStore.get('frf_guest_order')?.value;
  const guestOrderId = guestRaw ? verifyGuestCookieValue(guestRaw, getGuestCookieSecrets()) : null;

  if (!session?.user?.id && !guestOrderId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = verifyRazorpaySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payment verification payload' }, { status: 400 });
  }

  const env = getEnv();
  if (!env.NEXT_PUBLIC_RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    return NextResponse.json({ error: 'Payment gateway not configured' }, { status: 503 });
  }

  const db = getDb();
  const [order] = await db
    .select({
      id: schema.orders.id,
      userId: schema.orders.userId,
      paymentStatus: schema.orders.paymentStatus,
      razorpayOrderId: schema.orders.razorpayOrderId,
    })
    .from(schema.orders)
    .where(eq(schema.orders.id, parsed.data.order_id))
    .limit(1);

  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  const isOwner =
    (session?.user?.id && order.userId === session.user.id) || guestOrderId === order.id;
  if (!isOwner) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (order.paymentStatus === 'PAID') {
    return NextResponse.json({ ok: true, payment_status: 'PAID', already_paid: true });
  }

  if (!order.razorpayOrderId || order.razorpayOrderId !== parsed.data.razorpay_order_id) {
    return NextResponse.json(
      { error: 'Razorpay order mismatch for this order' },
      { status: 409 },
    );
  }

  const validSig = verifyRazorpayCheckoutSignature({
    razorpayOrderId: parsed.data.razorpay_order_id,
    razorpayPaymentId: parsed.data.razorpay_payment_id,
    razorpaySignature: parsed.data.razorpay_signature,
    keySecret: env.RAZORPAY_KEY_SECRET,
  });
  if (!validSig) {
    return NextResponse.json({ error: 'Invalid Razorpay signature' }, { status: 401 });
  }

  // Authoritative server-to-server payment lookup strictly OUTSIDE PostgreSQL transaction
  const payment = await fetchRazorpayPaymentFromApi(parsed.data.razorpay_payment_id).catch(() => null);
  if (!payment || payment.order_id !== order.razorpayOrderId) {
    return NextResponse.json(
      { error: 'Unable to verify payment with Razorpay right now' },
      { status: 502 },
    );
  }

  const isCaptured =
    (payment.status === 'captured' || payment.captured === true) &&
    payment.status !== 'failed' &&
    payment.status !== 'refunded';

  if (!isCaptured) {
    return NextResponse.json({
      ok: true,
      payment_status: order.paymentStatus,
      razorpay_status: payment.status,
    });
  }

  const outcome = await db.transaction((tx) =>
    finalizeCapturedRazorpayPaymentInTx(tx, {
      razorpayOrderId: order.razorpayOrderId!,
      razorpayPaymentId: payment.id,
      amountPaise: payment.amount,
      currency: payment.currency,
      paymentMethod: payment.method,
    }),
  );

  if (outcome.outboxEventId) {
    scheduleOutboxFlush([outcome.outboxEventId]);
  }

  return NextResponse.json({
    ok: true,
    payment_status: outcome.paymentStatus ?? 'PAID',
    already_paid: Boolean(outcome.alreadyPaid),
  });
}
