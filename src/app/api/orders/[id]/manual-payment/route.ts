import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFreshSessionWithPermissions, verifyGuestCookieValue } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getGuestCookieSecrets } from '@/lib/env';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const submitUtrSchema = z.object({
  utr_reference: z
    .string()
    .trim()
    .min(6, 'Enter a valid 12-digit UPI UTR or transaction reference')
    .max(60)
    .regex(/^[A-Za-z0-9._-]+$/, 'Reference should contain only letters, numbers, dots, or hyphens'),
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

  const body = await request.json().catch(() => null);
  const parsed = submitUtrSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid UTR reference' },
      { status: 400 },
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

  const isOwner =
    (session?.user?.id && order.userId === session.user.id) || guestOrderId === order.id;
  if (!isOwner) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (order.fulfillmentStatus === 'CANCELLED') {
    return NextResponse.json(
      { error: 'This order has been cancelled and can no longer accept payment.' },
      { status: 422 },
    );
  }

  if (order.paymentStatus !== 'PENDING') {
    return NextResponse.json(
      { error: `Order is already in status ${order.paymentStatus}.` },
      { status: 422 },
    );
  }

  const existingAttr = (order.attributionJson ?? {}) as Record<string, unknown>;
  const updatedAttr = {
    ...existingAttr,
    manual_utr_submitted: parsed.data.utr_reference.toUpperCase(),
    manual_payment_channel: parsed.data.payment_channel,
    manual_utr_submitted_at: new Date().toISOString(),
  };

  await db
    .update(schema.orders)
    .set({
      paymentMethod: parsed.data.payment_channel,
      attributionJson: updatedAttr as typeof schema.orders.$inferInsert.attributionJson,
    })
    .where(eq(schema.orders.id, order.id));

  return NextResponse.json({
    ok: true,
    utr_submitted: parsed.data.utr_reference.toUpperCase(),
    payment_channel: parsed.data.payment_channel,
  });
}
