import { eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { signGuestCookieValue } from '@/lib/auth/guards';
import { buildOrderShareContext, canShowOrderSharePrompt } from '@/lib/brand/harvest-share';
import { loadOrderManualPaymentWindow } from '@/lib/checkout/manual-payment-window';
import { getDb, schema } from '@/lib/db';
import { getGuestCookieSecrets, isProdRuntime } from '@/lib/env';
import { checkSlidingLimit } from '@/lib/security/rate-limit';
import {
  buildUpiDeepLink,
  getPaymentSupportSettings,
} from '@/lib/settings/storefront-settings';

export const dynamic = 'force-dynamic';

const trackOrderSchema = z.object({
  order_number: z.string().trim().min(5).max(40),
  phone: z.string().trim().min(8).max(25),
});

/**
 * Privacy-safe public order tracker:
 * Requires BOTH matching `order_number` AND matching last 10 digits of the checkout phone,
 * rate-limited via Upstash Redis, returning only non-PII status & shipment milestones.
 */
export async function POST(request: Request) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  const rl = await checkSlidingLimit({
    prefix: 'order:track',
    identifier: ip,
    requests: 20,
    window: '10 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: rl.unavailable
          ? 'Tracking service is temporarily unavailable. Please try again shortly.'
          : 'Too many tracking attempts. Please wait a few minutes.',
      },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = trackOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Enter a valid Order Number (e.g. FRF-2026-000001) and phone number.' },
      { status: 400 },
    );
  }

  const orderNoUpper = parsed.data.order_number.toUpperCase();
  const inputLast10 = parsed.data.phone.replace(/[^\d]/g, '').slice(-10);
  if (inputLast10.length < 8) {
    return NextResponse.json({ error: 'Enter the phone number used at checkout.' }, { status: 400 });
  }

  const db = getDb();
  const [order] = await db
    .select({
      id: schema.orders.id,
      orderNumber: schema.orders.orderNumber,
      customerPhoneE164: schema.orders.customerPhoneE164,
      paymentStatus: schema.orders.paymentStatus,
      paymentMethod: schema.orders.paymentMethod,
      razorpayOrderId: schema.orders.razorpayOrderId,
      fulfillmentStatus: schema.orders.fulfillmentStatus,
      returnClaimStatus: schema.orders.returnClaimStatus,
      isExport: schema.orders.isExport,
      destinationCountryCode: schema.orders.destinationCountryCode,
      grandTotalPaise: schema.orders.grandTotalPaise,
      walletUsedPaise: schema.orders.walletUsedPaise,
      amountDuePaise: schema.orders.amountDuePaise,
      attributionJson: schema.orders.attributionJson,
      createdAt: schema.orders.createdAt,
      paidAt: schema.orders.paidAt,
    })
    .from(schema.orders)
    .where(sql`UPPER(${schema.orders.orderNumber}) = ${orderNoUpper}`)
    .limit(1);

  const storedLast10 = (order?.customerPhoneE164 ?? '').replace(/[^\d]/g, '').slice(-10);
  if (!order || storedLast10 !== inputLast10) {
    return NextResponse.json(
      { error: 'No matching order found. Please check your Order Number and phone number.' },
      { status: 404 },
    );
  }

  const [shipments, itemRows, manualPaymentWindow, settings] = await Promise.all([
    db
      .select({
        id: schema.shipments.id,
        courierName: schema.shipments.courierName,
        awbCode: schema.shipments.awbCode,
        status: schema.shipments.status,
        trackingUrl: schema.shipments.trackingUrl,
        updatedAt: schema.shipments.updatedAt,
      })
      .from(schema.shipments)
      .where(eq(schema.shipments.orderId, order.id)),
    db
      .select({
        productId: schema.orderItems.productId,
        productTitle: schema.orderItems.productTitleSnapshot,
        variantLabel: schema.orderItems.variantLabelSnapshot,
        quantity: schema.orderItems.quantity,
        lineTotalPaise: schema.orderItems.lineTotalPaise,
        batchCode: schema.orderItems.batchCodeSnapshot,
        isMadeToOrder: schema.orderItems.isMadeToOrder,
        madeToOrderDispatchBy: schema.orderItems.madeToOrderDispatchBySnapshot,
        productSlug: schema.products.slug,
        productVillage: schema.products.villageOrigin,
        productImages: schema.products.imageUrlsJson,
        productApproval: schema.products.approvalStatus,
        productDeletedAt: schema.products.deletedAt,
      })
      .from(schema.orderItems)
      .leftJoin(schema.products, eq(schema.orderItems.productId, schema.products.id))
      .where(eq(schema.orderItems.orderId, order.id)),
    loadOrderManualPaymentWindow(order),
    getPaymentSupportSettings(),
  ]);

  const items = itemRows.map((r) => ({
    productTitle: r.productTitle,
    variantLabel: r.variantLabel,
    quantity: r.quantity,
    batchCode: r.batchCode,
    isMadeToOrder: r.isMadeToOrder,
    madeToOrderDispatchBy: r.madeToOrderDispatchBy,
  }));

  const attr = (order.attributionJson ?? {}) as Record<string, unknown>;
  const manualUtrSubmitted =
    typeof attr.manual_utr_submitted === 'string' && attr.manual_utr_submitted.length > 0
      ? attr.manual_utr_submitted
      : null;
  const manualPaymentMarkedPaid = Boolean(
    attr.manual_payment_marked_paid === true || Boolean(manualUtrSubmitted),
  );
  const canPayViaUpi = manualPaymentWindow.canPayViaUpi;

  const shareContext = canShowOrderSharePrompt({
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    manualUtrSubmitted,
    manualPaymentMarkedPaid,
  })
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
            title: r.productTitle,
            village: r.productVillage ?? null,
            imageUrl: Array.isArray(r.productImages) ? (r.productImages[0] ?? null) : null,
            lineTotalPaise: r.lineTotalPaise,
          })),
      )
    : null;

  const response = NextResponse.json({
    ok: true,
    order: {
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
      created_at: order.createdAt.toISOString(),
      paid_at: order.paidAt ? order.paidAt.toISOString() : null,
      reservation_expired: manualPaymentWindow.reservationExpired,
      reservation_expires_at: manualPaymentWindow.reservationExpiresAt
        ? manualPaymentWindow.reservationExpiresAt.toISOString()
        : null,
      manual_utr_submitted: manualUtrSubmitted,
      manual_payment_marked_paid: manualPaymentMarkedPaid,
      manual_payment_info: canPayViaUpi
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
      support_whatsapp_number:
        manualPaymentWindow.reservationExpired || manualPaymentMarkedPaid
          ? settings.whatsapp_number
          : null,
      shipments,
      items,
      share_context: shareContext,
    },
  });

  // Mint signed HttpOnly guest order cookie ONLY when this unpaid manual-UPI order is still payable,
  // enabling cross-device 1-tap "I Have Paid" / "Reset to Pay" via POST /api/orders/[id]/manual-payment without weakening auth.
  if (canPayViaUpi) {
    const secrets = getGuestCookieSecrets();
    const signedOrderCookie = signGuestCookieValue(order.id, secrets.current, {
      ttlSeconds: 60 * 60 * 24 * 7,
    });
    response.cookies.set('frf_guest_order', signedOrderCookie, {
      httpOnly: true,
      secure: isProdRuntime(),
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
  }

  return response;
}
