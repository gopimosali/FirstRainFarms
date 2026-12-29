import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import {
  canOrderAcceptManualPayment,
  resolveManualPaymentWindow,
  type ManualPaymentWindowState,
} from '@/lib/settings/payment-links';

/**
 * Loads reservation hold expiry for a pending manual-UPI order across both
 * physical stock (`inventory_reservations`) and made-to-order holds
 * (`made_to_order_reservations`). Skips DB queries entirely when the order is
 * already PAID, CANCELLED, EXPIRED, FAILED, or Razorpay-backed.
 */
export async function loadOrderManualPaymentWindow(order: {
  id: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  paymentMethod: string | null;
  razorpayOrderId: string | null;
  amountDuePaise: number;
  createdAt: Date;
}): Promise<ManualPaymentWindowState> {
  if (
    !canOrderAcceptManualPayment({
      paymentStatus: order.paymentStatus,
      fulfillmentStatus: order.fulfillmentStatus,
      paymentMethod: order.paymentMethod,
      razorpayOrderId: order.razorpayOrderId,
      amountDuePaise: order.amountDuePaise,
    })
  ) {
    return {
      canPayViaUpi: false,
      reservationExpired: false,
      reservationExpiresAt: null,
    };
  }

  const db = getDb();
  const [physicalHolds, mtoHolds] = await Promise.all([
    db
      .select({
        status: schema.inventoryReservations.status,
        expiresAt: schema.inventoryReservations.expiresAt,
      })
      .from(schema.inventoryReservations)
      .where(eq(schema.inventoryReservations.orderId, order.id)),
    db
      .select({
        status: schema.madeToOrderReservations.status,
        expiresAt: schema.madeToOrderReservations.expiresAt,
      })
      .from(schema.madeToOrderReservations)
      .where(eq(schema.madeToOrderReservations.orderId, order.id)),
  ]);

  const allHolds = [...physicalHolds, ...mtoHolds];
  const heldExpiresAtList = allHolds
    .filter((h) => h.status === 'HELD')
    .map((h) => h.expiresAt);
  const hasExpiredHold = allHolds.some((h) => h.status === 'EXPIRED');

  return resolveManualPaymentWindow({
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    paymentMethod: order.paymentMethod,
    razorpayOrderId: order.razorpayOrderId,
    amountDuePaise: order.amountDuePaise,
    createdAt: order.createdAt,
    heldExpiresAtList,
    hasExpiredHold,
  });
}
