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

const markPaidSchema = z.object({
  action: z.literal('mark_paid'),
  payment_channel: z.literal('MANUAL_UPI').default('MANUAL_UPI'),
});

const resetToPaySchema = z.object({
  action: z.literal('reset_to_pay'),
});

const legacySubmitUtrSchema = z.object({
  action: z.literal('submit_utr').optional(),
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

const manualPaymentRequestSchema = z.union([
  markPaidSchema,
  resetToPaySchema,
  legacySubmitUtrSchema,
]);

/**
 * Allows the authenticated order owner (or signed guest-order cookie holder) to:
 * - 1-tap mark their manual UPI payment as sent (`action: 'mark_paid'`),
 * - reset back to the UPI payment options (`action: 'reset_to_pay'`) while still PENDING, or
 * - (legacy) submit an optional UPI UTR reference (`utr_reference`).
 *
 * NEVER marks the order PAID directly — staff with `payments:verify` always verify in their
 * bank/UPI app before confirming.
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
  const parsed = manualPaymentRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid payment update request' },
      { status: 400 },
    );
  }

  if (order.fulfillmentStatus === 'CANCELLED') {
    return NextResponse.json(
      {
        error: 'This order has been cancelled and can no longer accept payment.',
        code: 'ORDER_CANCELLED',
      },
      { status: 422 },
    );
  }

  if (order.razorpayOrderId) {
    return NextResponse.json(
      { error: 'This order uses instant Razorpay checkout and does not accept manual UPI updates.' },
      { status: 422 },
    );
  }

  if (order.paymentStatus !== 'PENDING') {
    return NextResponse.json(
      {
        error:
          order.paymentStatus === 'PAID'
            ? 'Payment for this order is already confirmed.'
            : `Order is already in status ${order.paymentStatus}.`,
        code: 'PAYMENT_STATUS_LOCKED',
        payment_status: order.paymentStatus,
      },
      { status: 422 },
    );
  }

  const existingAttrBeforeLock = (order.attributionJson ?? {}) as Record<string, unknown>;
  const existingSubmittedUtr =
    typeof existingAttrBeforeLock.manual_utr_submitted === 'string' &&
    existingAttrBeforeLock.manual_utr_submitted.length > 0
      ? existingAttrBeforeLock.manual_utr_submitted
      : null;
  const alreadyMarkedPaid =
    existingAttrBeforeLock.manual_payment_marked_paid === true || Boolean(existingSubmittedUtr);

  const reqData = parsed.data;
  const isResetAction = reqData.action === 'reset_to_pay';

  if (isResetAction || !alreadyMarkedPaid) {
    const manualWindow = await loadOrderManualPaymentWindow(order);
    if (manualWindow.reservationExpired) {
      return NextResponse.json(
        {
          error:
            'The payment window for this order has closed. If you already paid, please contact our support team with your order number.',
          code: 'RESERVATION_EXPIRED',
        },
        { status: 422 },
      );
    }
  }

  if (isResetAction) {
    const txOutcome = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${order.id} FOR UPDATE`);
      const [lockedOrder] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, order.id))
        .limit(1);

      if (!lockedOrder || lockedOrder.fulfillmentStatus === 'CANCELLED') {
        return {
          error: 'This order has been cancelled and can no longer accept payment.',
          code: 'ORDER_CANCELLED',
          status: 422 as const,
        };
      }
      if (lockedOrder.paymentStatus !== 'PENDING') {
        return {
          error:
            lockedOrder.paymentStatus === 'PAID'
              ? 'Payment for this order is already confirmed.'
              : `Order is already in status ${lockedOrder.paymentStatus}.`,
          code: 'PAYMENT_STATUS_LOCKED',
          paymentStatus: lockedOrder.paymentStatus,
          status: 422 as const,
        };
      }

      const existingAttr = (lockedOrder.attributionJson ?? {}) as Record<string, unknown>;
      const updatedAttr = { ...existingAttr };
      delete updatedAttr.manual_payment_marked_paid;
      delete updatedAttr.manual_payment_marked_paid_at;
      delete updatedAttr.manual_utr_submitted;
      delete updatedAttr.manual_utr_submitted_at;
      // Preserve manual_payment_notified_at so toggling Reset <-> Paid never spams staff emails

      await tx
        .update(schema.orders)
        .set({
          attributionJson: updatedAttr as typeof schema.orders.$inferInsert.attributionJson,
        })
        .where(eq(schema.orders.id, lockedOrder.id));

      return { ok: true as const };
    });

    if ('error' in txOutcome) {
      return NextResponse.json(
        {
          error: txOutcome.error,
          ...('code' in txOutcome && txOutcome.code ? { code: txOutcome.code } : {}),
          ...('paymentStatus' in txOutcome && txOutcome.paymentStatus
            ? { payment_status: txOutcome.paymentStatus }
            : {}),
        },
        { status: txOutcome.status },
      );
    }

    return NextResponse.json({
      ok: true,
      action: 'reset_to_pay',
      manual_payment_marked_paid: false,
      utr_submitted: null,
    });
  }

  const normalizedUtr =
    'utr_reference' in reqData ? reqData.utr_reference.toUpperCase() : null;
  const paymentChannel = reqData.payment_channel;

  const txOutcome = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${order.id} FOR UPDATE`);
    const [lockedOrder] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, order.id))
      .limit(1);

    if (!lockedOrder || lockedOrder.fulfillmentStatus === 'CANCELLED') {
      return {
        error: 'This order has been cancelled and can no longer accept payment.',
        code: 'ORDER_CANCELLED',
        status: 422 as const,
      };
    }
    if (lockedOrder.paymentStatus !== 'PENDING') {
      return {
        error:
          lockedOrder.paymentStatus === 'PAID'
            ? 'Payment for this order is already confirmed.'
            : `Order is already in status ${lockedOrder.paymentStatus}.`,
        code: 'PAYMENT_STATUS_LOCKED',
        paymentStatus: lockedOrder.paymentStatus,
        status: 422 as const,
      };
    }

    const existingAttr = (lockedOrder.attributionJson ?? {}) as Record<string, unknown>;
    const nowIso = new Date().toISOString();

    if (normalizedUtr && existingAttr.manual_utr_submitted === normalizedUtr) {
      return { ok: true as const, deduplicated: true, outboxEventId: null };
    }
    if (!normalizedUtr && existingAttr.manual_payment_marked_paid === true) {
      return { ok: true as const, deduplicated: true, outboxEventId: null };
    }

    const prevAlertCount =
      typeof existingAttr.manual_payment_alert_count === 'number'
        ? existingAttr.manual_payment_alert_count
        : typeof existingAttr.manual_payment_notified_at === 'string'
          ? 1
          : 0;
    // Allow up to 2 manager alerts per order so an accidental tap -> immediate reset -> real payment
    // still alerts staff, while repeated Reset <-> Paid toggling can never spam staff emails.
    const shouldEmitStaffAlert = Boolean(normalizedUtr) || prevAlertCount < 2;

    const updatedAttr: Record<string, unknown> = {
      ...existingAttr,
      manual_payment_marked_paid: true,
      manual_payment_marked_paid_at: nowIso,
      manual_payment_channel: paymentChannel,
      ...(shouldEmitStaffAlert
        ? {
            manual_payment_notified_at: nowIso,
            manual_payment_alert_count: prevAlertCount + 1,
          }
        : {}),
      ...(normalizedUtr
        ? {
            manual_utr_submitted: normalizedUtr,
            manual_utr_submitted_at: nowIso,
          }
        : {}),
    };

    await tx
      .update(schema.orders)
      .set({
        paymentMethod: paymentChannel,
        attributionJson: updatedAttr as typeof schema.orders.$inferInsert.attributionJson,
      })
      .where(eq(schema.orders.id, lockedOrder.id));

    if (!shouldEmitStaffAlert) {
      return { ok: true as const, deduplicated: false, outboxEventId: null };
    }

    const [ev] = await tx
      .insert(schema.domainOutboxEvents)
      .values({
        eventName: 'order/manual_utr_submitted',
        aggregateType: 'ORDER',
        aggregateId: lockedOrder.id,
        payloadJson: {
          order_id: lockedOrder.id,
          order_number: lockedOrder.orderNumber,
          ...(normalizedUtr ? { utr_reference: normalizedUtr } : {}),
          marked_paid: true,
          payment_channel: paymentChannel,
        },
      })
      .returning({ id: schema.domainOutboxEvents.id });

    return { ok: true as const, deduplicated: false, outboxEventId: ev?.id ?? null };
  });

  if ('error' in txOutcome) {
    return NextResponse.json(
      {
        error: txOutcome.error,
        ...('code' in txOutcome && txOutcome.code ? { code: txOutcome.code } : {}),
        ...('paymentStatus' in txOutcome && txOutcome.paymentStatus
          ? { payment_status: txOutcome.paymentStatus }
          : {}),
      },
      { status: txOutcome.status },
    );
  }

  if (txOutcome.outboxEventId) {
    scheduleOutboxFlush([txOutcome.outboxEventId]);
  }

  return NextResponse.json({
    ok: true,
    action: normalizedUtr ? 'submit_utr' : 'mark_paid',
    manual_payment_marked_paid: true,
    utr_submitted: normalizedUtr,
    payment_channel: paymentChannel,
    deduplicated: txOutcome.deduplicated,
  });
}
