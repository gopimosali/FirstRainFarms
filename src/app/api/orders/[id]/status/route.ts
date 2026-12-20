import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getFreshSessionWithPermissions, verifyGuestCookieValue } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getGuestCookieSecrets } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid order ID' }, { status: 400 });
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
    (session?.user?.id && order.userId === session.user.id) ||
    session?.permissions.has('orders:read') ||
    guestOrderId === order.id;

  if (!isOwner) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const items = await db
    .select({
      id: schema.orderItems.id,
      title: schema.orderItems.productTitleSnapshot,
      variant: schema.orderItems.variantLabelSnapshot,
      sku: schema.orderItems.skuSnapshot,
      batch_code: schema.orderItems.batchCodeSnapshot,
      quantity: schema.orderItems.quantity,
      line_total_paise: schema.orderItems.lineTotalPaise,
    })
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, order.id));

  return NextResponse.json({
    id: order.id,
    order_number: order.orderNumber,
    payment_status: order.paymentStatus,
    fulfillment_status: order.fulfillmentStatus,
    return_claim_status: order.returnClaimStatus,
    is_export: order.isExport,
    destination_country_code: order.destinationCountryCode,
    grand_total_paise: order.grandTotalPaise,
    wallet_used_paise: order.walletUsedPaise,
    amount_due_paise: order.amountDuePaise,
    paid_at: order.paidAt?.toISOString() ?? null,
    items,
  });
}
