import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getFreshSessionWithPermissions, verifyGuestCookieValue } from '@/lib/auth/guards';
import { buildOrderShareContext } from '@/lib/brand/harvest-share';
import { loadOrderManualPaymentWindow } from '@/lib/checkout/manual-payment-window';
import { getDb, schema } from '@/lib/db';
import { getGuestCookieSecrets } from '@/lib/env';
import {
  buildUpiDeepLink,
  getPaymentSupportSettings,
} from '@/lib/settings/storefront-settings';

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
    (session?.permissions.has('orders:read') && !session.user.vendorId) ||
    guestOrderId === order.id;

  if (!isOwner) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const [itemRows, settings, manualPaymentWindow] = await Promise.all([
    db
      .select({
        id: schema.orderItems.id,
        productId: schema.orderItems.productId,
        title: schema.orderItems.productTitleSnapshot,
        variant: schema.orderItems.variantLabelSnapshot,
        sku: schema.orderItems.skuSnapshot,
        batch_code: schema.orderItems.batchCodeSnapshot,
        is_made_to_order: schema.orderItems.isMadeToOrder,
        made_to_order_dispatch_by: schema.orderItems.madeToOrderDispatchBySnapshot,
        quantity: schema.orderItems.quantity,
        line_total_paise: schema.orderItems.lineTotalPaise,
        productSlug: schema.products.slug,
        productVillage: schema.products.villageOrigin,
        productImages: schema.products.imageUrlsJson,
        productApproval: schema.products.approvalStatus,
        productDeletedAt: schema.products.deletedAt,
        reviewStatus: schema.productReviews.status,
      })
      .from(schema.orderItems)
      .leftJoin(schema.products, eq(schema.orderItems.productId, schema.products.id))
      .leftJoin(
        schema.productReviews,
        eq(schema.productReviews.orderItemId, schema.orderItems.id),
      )
      .where(eq(schema.orderItems.orderId, order.id)),
    getPaymentSupportSettings(),
    loadOrderManualPaymentWindow(order),
  ]);

  const items = itemRows.map((row) => ({
    id: row.id,
    product_id: row.productId,
    product_slug:
      row.productSlug && row.productApproval === 'APPROVED' && row.productDeletedAt === null
        ? row.productSlug
        : null,
    title: row.title,
    variant: row.variant,
    sku: row.sku,
    batch_code: row.batch_code,
    is_made_to_order: row.is_made_to_order,
    made_to_order_dispatch_by: row.made_to_order_dispatch_by,
    quantity: row.quantity,
    line_total_paise: row.line_total_paise,
    review_status: row.reviewStatus ?? null,
  }));

  const isClosedOrRefunded =
    order.fulfillmentStatus === 'CANCELLED' ||
    order.paymentStatus === 'EXPIRED' ||
    order.paymentStatus === 'FAILED' ||
    order.paymentStatus === 'REFUNDED' ||
    order.paymentStatus === 'PARTIALLY_REFUNDED';

  const shareContext = !isClosedOrRefunded
    ? buildOrderShareContext(
        itemRows
          .filter(
            (r) =>
              r.productSlug &&
              r.productApproval === 'APPROVED' &&
              r.productDeletedAt === null,
          )
          .map((r) => ({
            productId: r.productId,
            slug: r.productSlug!,
            title: r.title,
            village: r.productVillage ?? null,
            imageUrl: Array.isArray(r.productImages) ? (r.productImages[0] ?? null) : null,
            lineTotalPaise: r.line_total_paise,
          })),
      )
    : null;

  const attr = (order.attributionJson ?? {}) as Record<string, unknown>;
  const isManualPayment =
    !order.razorpayOrderId &&
    order.amountDuePaise > 0 &&
    (order.paymentMethod === 'MANUAL_UPI' || order.paymentMethod === 'MANUAL_BANK');
  const canAcceptManualPayment = manualPaymentWindow.canPayViaUpi;

  return NextResponse.json({
    id: order.id,
    order_number: order.orderNumber,
    created_at: order.createdAt.toISOString(),
    payment_status: order.paymentStatus,
    payment_method: order.paymentMethod,
    payment_mode: isManualPayment ? 'MANUAL_UPI' : order.amountDuePaise === 0 ? 'WALLET' : 'RAZORPAY',
    fulfillment_status: order.fulfillmentStatus,
    return_claim_status: order.returnClaimStatus,
    is_export: order.isExport,
    destination_country_code: order.destinationCountryCode,
    subtotal_paise: order.subtotalPaise,
    discount_paise: order.discountPaise,
    coupon_code: order.couponCodeSnapshot ?? null,
    shipping_fee_paise: order.shippingFeePaise,
    shipping_tax_paise: order.shippingTaxPaise,
    grand_total_paise: order.grandTotalPaise,
    wallet_used_paise: order.walletUsedPaise,
    amount_due_paise: order.amountDuePaise,
    paid_at: order.paidAt?.toISOString() ?? null,
    shipping_carrier_label:
      typeof attr.shipping_carrier_label === 'string' ? attr.shipping_carrier_label : null,
    shipping_distance_km:
      typeof attr.shipping_distance_km === 'number' ? attr.shipping_distance_km : null,
    manual_utr_submitted:
      typeof attr.manual_utr_submitted === 'string' ? attr.manual_utr_submitted : null,
    manual_payment_marked_paid: Boolean(
      attr.manual_payment_marked_paid === true ||
        (typeof attr.manual_utr_submitted === 'string' && attr.manual_utr_submitted.length > 0),
    ),
    reservation_expired: manualPaymentWindow.reservationExpired,
    guest_account_requested: Boolean(!order.userId && attr.guest_account_requested === true),
    is_signed_in_owner: Boolean(session?.user?.id && order.userId === session.user.id),
    manual_payment_info: canAcceptManualPayment
      ? {
          upi_id: settings.upi_id,
          upi_payee_name: settings.upi_payee_name,
          upi_deep_link: buildUpiDeepLink({
            upiId: settings.upi_id,
            payeeName: settings.upi_payee_name,
            amountPaise: order.amountDuePaise,
            orderNumber: order.orderNumber,
          }),
          whatsapp_number: settings.whatsapp_number,
          payment_note: settings.payment_note,
        }
      : null,
    share_context: shareContext,
    items,
  });
}
