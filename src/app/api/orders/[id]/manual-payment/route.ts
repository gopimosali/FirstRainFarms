import { eq, sql } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFreshSessionWithPermissions, verifyGuestCookieValue } from '@/lib/auth/guards';
import { loadOrderManualPaymentWindow } from '@/lib/checkout/manual-payment-window';
import { getDb, schema } from '@/lib/db';
import { getGuestCookieSecrets } from '@/lib/env';
import { scheduleOutboxFlush } from '@/lib/notifications/outbox-dispatcher';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const submitUtrSchema = z.object({
  utr_reference: z
    .string()
    .transform((v) => v.replace(/\s+/g, '').trim())
    .pipe(
      z
        .string()
        .min(6, 'Enter a valid 12-digit UPI UTR or transaction reference')
        .max(60)
        .regex(/^[A-Za-z0-9._-]+$/, 'Reference should contain only letters, numbers, dots, or hyphens'),
    ),
  payment_channel: z.literal('MANUAL_UPI').default('MANUAL_UPI'),
});

/**
 * Allows the authenticated order owner (or signed guest-order cookie holder) to submit their
 * UPI UTR reference for Admin verification. NEVER marks the order PAID directly!
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid order ID' }, { status: 400 });
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';
  const rl = await checkSlidingLimit({
    prefix: 'order:manual-utr',
    identifier: ip,
    requests: 15,
    window: '10 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: rl.unavailable ? 'Service temporarily unavailable.' : 'Too many attempts.' },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const session = await getFreshSessionWithPermissions().catch(() => null);
  const cookieStore = await cookies();
  const guestRaw = cookieStore.get('frf_guest_order')?.value;
  const guestOrderId = guestRaw ? verifyGuestCookieValue(guestRaw, getGuestCookieSecrets()) : null;

  const db = getDb();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.id, id))
    .limit(1);

  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  // Enforce ownership BEFORE body validation (403 before 400)
  const isOwner =
    (session?.user?.id && order.userId === session.user.id) || guestOrderId === order.id;
  if (!isOwner) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = submitUtrSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid UTR reference' },
      { status: 400 },
    );
  }

  if (order.fulfillmentStatus === 'CANCELLED') {
    return NextResponse.json(
      { error: 'This order has been cancelled and can no longer accept payment.' },
      { status: 422 },
    );
  }

  if (order.razorpayOrderId) {
    return NextResponse.json(
      { error: 'This order uses instant Razorpay checkout and does not accept manual UTR references.' },
      { status: 422 },
    );
  }

  if (order.paymentStatus !== 'PENDING') {
    return NextResponse.json(
      { error: `Order is already in status ${order.paymentStatus}.` },
      { status: 422 },
    );
  }

  const existingAttrBeforeLock = (order.attributionJson ?? {}) as Record<string, unknown>;
  const existingSubmittedUtr =
    typeof existingAttrBeforeLock.manual_utr_submitted === 'string'
      ? existingAttrBeforeLock.manual_utr_submitted
      : null;

  if (!existingSubmittedUtr) {
    const manualWindow = await loadOrderManualPaymentWindow(order);
    if (manualWindow.reservationExpired) {
      return NextResponse.json(
        {
          error:
            'The payment window for this order has expired. If you already paid, please share your 12-digit UTR with our support team.',
          code: 'RESERVATION_EXPIRED',
        },
        { status: 422 },
      );
    }
  }

  const normalizedUtr = parsed.data.utr_reference.toUpperCase();

  const txOutcome = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${order.id} FOR UPDATE`);
    const [lockedOrder] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, order.id))
      .limit(1);

    if (!lockedOrder || lockedOrder.fulfillmentStatus === 'CANCELLED') {
      return { error: 'This order has been cancelled and can no longer accept payment.', status: 422 as const };
    }
    if (lockedOrder.paymentStatus !== 'PENDING') {
      return { error: `Order is already in status ${lockedOrder.paymentStatus}.`, status: 422 as const };
    }

    const existingAttr = (lockedOrder.attributionJson ?? {}) as Record<string, unknown>;
    if (existingAttr.manual_utr_submitted === normalizedUtr) {
      return { ok: true as const, deduplicated: true, outboxEventId: null };
    }

    const updatedAttr = {
      ...existingAttr,
      manual_utr_submitted: normalizedUtr,
      manual_payment_channel: parsed.data.payment_channel,
      manual_utr_submitted_at: new Date().toISOString(),
    };

    await tx
      .update(schema.orders)
      .set({
        paymentMethod: parsed.data.payment_channel,
        attributionJson: updatedAttr as typeof schema.orders.$inferInsert.attributionJson,
      })
      .where(eq(schema.orders.id, lockedOrder.id));

    const [ev] = await tx
      .insert(schema.domainOutboxEvents)
      .values({
        eventName: 'order/manual_utr_submitted',
        aggregateType: 'ORDER',
        aggregateId: lockedOrder.id,
        payloadJson: {
          order_id: lockedOrder.id,
          order_number: lockedOrder.orderNumber,
          utr_reference: normalizedUtr,
          payment_channel: parsed.data.payment_channel,
        },
      })
      .returning({ id: schema.domainOutboxEvents.id });

    return { ok: true as const, deduplicated: false, outboxEventId: ev?.id ?? null };
  });

  if ('error' in txOutcome) {
    return NextResponse.json({ error: txOutcome.error }, { status: txOutcome.status });
  }

  if (txOutcome.outboxEventId) {
    scheduleOutboxFlush([txOutcome.outboxEventId]);
  }

  return NextResponse.json({
    ok: true,
    utr_submitted: normalizedUtr,
    payment_channel: parsed.data.payment_channel,
    deduplicated: txOutcome.deduplicated,
  });
}
