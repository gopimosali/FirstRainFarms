import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { nextStatutoryDocumentNumber } from '@/lib/checkout/engine';
import {
  commitHeldMtoReservations,
  commitLateMtoCapacity,
  findLateMtoCapacityPlan,
  releaseHeldMtoReservations,
} from '@/lib/checkout/made-to-order';
import {
  hasUnharvestedMadeToOrderItem,
  suggestHarvestBatchCode,
} from '@/lib/checkout/made-to-order-rules';
import { schema } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { scheduleOutboxFlush } from '@/lib/notifications/outbox-dispatcher';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';
import { calculateInvoiceTaxTotals, resolveGstStateCode } from '@/lib/tax/gst';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

const confirmManualPaymentSchema = z.object({
  order_id: z.string().uuid(),
  utr_reference: z
    .string()
    .trim()
    .min(4, 'Enter the UPI UTR transaction reference')
    .max(60)
    .regex(/^[A-Za-z0-9._-]+$/, 'Reference should contain only letters, numbers, dots, or hyphens'),
  payment_channel: z.enum(['MANUAL_UPI', 'MANUAL_BANK']).default('MANUAL_UPI'),
  note: z.string().trim().max(200).optional(),
});

const cancelUnpaidOrderSchema = z.object({
  order_id: z.string().uuid(),
  reason: z.string().trim().min(3).max(200).default('Payment not received'),
});

const optionalUuidSchema = z
  .string()
  .trim()
  .uuid('Invalid vendor sub-order ID')
  .optional()
  .nullable()
  .or(z.literal('').transform(() => null));

const manualDispatchSchema = z
  .object({
    order_id: z.string().uuid(),
    vendor_order_id: optionalUuidSchema,
    dispatch_type: z.enum(['LOCAL_RIDER', 'COURIER']).default('COURIER'),
    courier_name: z.string().trim().min(2, 'Enter rider or courier name').max(100),
    awb_code: z.string().trim().max(100).optional().or(z.literal('')),
    rider_phone: z.string().trim().max(20).optional().or(z.literal('')),
    delivery_note: z.string().trim().max(200).optional().or(z.literal('')),
    tracking_url: z
      .string()
      .trim()
      .url('Enter a valid https:// tracking URL')
      .refine((v) => v.startsWith('https://') || v.startsWith('http://'), {
        message: 'Tracking URL must start with https:// or http://',
      })
      .optional()
      .or(z.literal('')),
    shipping_cost_paise: z.number().int().min(0).max(50_000_000).default(0),
  })
  .superRefine((data, ctx) => {
    if (data.dispatch_type === 'COURIER' && (!data.awb_code || data.awb_code.trim().length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['awb_code'],
        message: 'Enter a Tracking / AWB number (at least 3 characters) for courier dispatch.',
      });
    }
  });

const markDeliveredSchema = z.object({
  order_id: z.string().uuid(),
  vendor_order_id: optionalUuidSchema,
  location: z.string().trim().max(150).optional(),
});

const ALREADY_DISPATCHED_OR_TERMINAL = new Set(['SHIPPED', 'DELIVERED', 'RTO', 'CANCELLED']);
const ALREADY_DELIVERED_OR_TERMINAL = new Set(['DELIVERED', 'RTO', 'CANCELLED']);

export interface MultiVendorDispatchPlan<
  T extends { id: string; subOrderNumber: string; fulfillmentStatus: string; fulfillmentMode: string },
> {
  targetVos: T[];
  shipmentVendorOrderId: string | null;
  originType: 'HUB' | 'VENDOR';
  nextParentFulfillmentStatus: 'SHIPPED' | 'PARTIALLY_SHIPPED';
  isPartial: boolean;
}

/**
 * Resolves which vendor_orders are shipped in a manual dispatch (either all remaining
 * unshipped sub-orders consolidated at HUB, or a single specific sub-order).
 */
export function resolveMultiVendorDispatchPlan<
  T extends { id: string; subOrderNumber: string; fulfillmentStatus: string; fulfillmentMode: string },
>(vos: T[], requestedVendorOrderId?: string | null): MultiVendorDispatchPlan<T> {
  if (vos.length === 0) {
    throw new Error('VENDOR_ORDER_NOT_FOUND: No vendor sub-orders found for this order.');
  }

  let targetVos: T[];
  if (requestedVendorOrderId) {
    const matched = vos.find((vo) => vo.id === requestedVendorOrderId);
    if (!matched) {
      throw new Error('VENDOR_ORDER_NOT_FOUND: Selected vendor sub-order does not belong to this order.');
    }
    if (ALREADY_DISPATCHED_OR_TERMINAL.has(matched.fulfillmentStatus)) {
      throw new Error(
        `INVALID_FULFILLMENT_STATUS: Sub-order ${matched.subOrderNumber} is already ${matched.fulfillmentStatus}.`,
      );
    }
    targetVos = [matched];
  } else {
    targetVos = vos.filter((vo) => !ALREADY_DISPATCHED_OR_TERMINAL.has(vo.fulfillmentStatus));
    if (targetVos.length === 0) {
      throw new Error(
        'INVALID_FULFILLMENT_STATUS: All vendor sub-orders on this order have already been dispatched or closed.',
      );
    }
  }

  const targetIds = new Set(targetVos.map((v) => v.id));
  const activeVos = vos.filter(
    (vo) => vo.fulfillmentStatus !== 'CANCELLED' && vo.fulfillmentStatus !== 'RTO',
  );
  const allDispatchedOrDelivered = activeVos.every(
    (vo) =>
      targetIds.has(vo.id) ||
      vo.fulfillmentStatus === 'SHIPPED' ||
      vo.fulfillmentStatus === 'DELIVERED',
  );

  // Hub-consolidated multi-vendor shipments store vendorOrderId = null (representing all sub-orders in the box).
  // Single-vendor orders or single-sub-order partial dispatches store that exact vendorOrderId.
  const shipmentVendorOrderId = targetVos.length === 1 ? targetVos[0]!.id : null;
  const originType: 'HUB' | 'VENDOR' =
    requestedVendorOrderId && targetVos[0]?.fulfillmentMode === 'VENDOR_DIRECT'
      ? 'VENDOR'
      : 'HUB';
  const isPartial = activeVos.length > 1 && targetVos.length < activeVos.length;

  return {
    targetVos,
    shipmentVendorOrderId,
    originType,
    nextParentFulfillmentStatus: allDispatchedOrDelivered ? 'SHIPPED' : 'PARTIALLY_SHIPPED',
    isPartial,
  };
}

export interface MultiVendorDeliveryPlan<
  T extends { id: string; subOrderNumber: string; fulfillmentStatus: string },
> {
  targetVos: T[];
  allDelivered: boolean;
  nextParentFulfillmentStatus: 'DELIVERED' | 'PARTIALLY_SHIPPED';
  outboxVendorOrderId: string | null;
}

/**
 * Resolves which vendor_orders are marked DELIVERED in a manual delivery action.
 * Never silently marks unshipped sub-orders as DELIVERED on multi-vendor orders so an
 * unshipped producer never enters the 48-hour payout settlement window prematurely.
 */
export function resolveMultiVendorDeliveryPlan<
  T extends { id: string; subOrderNumber: string; fulfillmentStatus: string },
>(vos: T[], requestedVendorOrderId?: string | null): MultiVendorDeliveryPlan<T> {
  if (vos.length === 0) {
    throw new Error('VENDOR_ORDER_NOT_FOUND: No vendor sub-orders found for this order.');
  }

  const isMultiVendor = vos.length > 1;
  let targetVos: T[];
  if (requestedVendorOrderId) {
    const matched = vos.find((vo) => vo.id === requestedVendorOrderId);
    if (!matched) {
      throw new Error('VENDOR_ORDER_NOT_FOUND: Selected vendor sub-order does not belong to this order.');
    }
    if (ALREADY_DELIVERED_OR_TERMINAL.has(matched.fulfillmentStatus)) {
      throw new Error(
        `INVALID_FULFILLMENT_STATUS: Sub-order ${matched.subOrderNumber} is already ${matched.fulfillmentStatus}.`,
      );
    }
    if (isMultiVendor && matched.fulfillmentStatus !== 'SHIPPED') {
      throw new Error(
        `INVALID_FULFILLMENT_STATUS: Dispatch sub-order ${matched.subOrderNumber} before marking it delivered.`,
      );
    }
    targetVos = [matched];
  } else {
    const shippedVos = vos.filter((vo) => vo.fulfillmentStatus === 'SHIPPED');
    if (shippedVos.length > 0) {
      // Only mark already-shipped sub-orders delivered; never settle unshipped sub-orders.
      targetVos = shippedVos;
    } else if (!isMultiVendor) {
      targetVos = vos.filter((vo) => !ALREADY_DELIVERED_OR_TERMINAL.has(vo.fulfillmentStatus));
      if (targetVos.length === 0) {
        throw new Error('ALREADY_DELIVERED: This order is already delivered.');
      }
    } else {
      const remaining = vos.filter((vo) => !ALREADY_DELIVERED_OR_TERMINAL.has(vo.fulfillmentStatus));
      if (remaining.length === 0) {
        throw new Error('ALREADY_DELIVERED: All vendor sub-orders on this order are already delivered.');
      }
      throw new Error(
        'INVALID_FULFILLMENT_STATUS: Dispatch at least one sub-order before marking it delivered.',
      );
    }
  }

  const targetIds = new Set(targetVos.map((v) => v.id));
  const activeVos = vos.filter(
    (vo) => vo.fulfillmentStatus !== 'CANCELLED' && vo.fulfillmentStatus !== 'RTO',
  );
  const allDelivered = activeVos.every(
    (vo) => targetIds.has(vo.id) || vo.fulfillmentStatus === 'DELIVERED',
  );

  return {
    targetVos,
    allDelivered,
    nextParentFulfillmentStatus: allDelivered ? 'DELIVERED' : 'PARTIALLY_SHIPPED',
    outboxVendorOrderId: targetVos.length === 1 ? targetVos[0]!.id : null,
  };
}

const recordAdminMtoHarvestSchema = z.object({
  order_id: z.string().uuid(),
  order_item_id: z.string().uuid(),
  batch_code: z
    .string()
    .trim()
    .min(3, 'Batch code must be at least 3 characters')
    .max(60)
    .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, numbers, dots, underscores, or hyphens'),
  harvest_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter harvest date as YYYY-MM-DD'),
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter best-before date as YYYY-MM-DD'),
  customer_delay_approved: z.boolean().default(false),
});

/**
 * Records the actual post-harvest batch for a paid Made-to-Order ("Freshly Picked") item
 * from the Admin / Staff console before manual dispatch.
 */
export async function recordAdminMtoHarvestBatch(rawInput: unknown) {
  return executeGuardedMutation({
    permission: 'orders:fulfill',
    schema: recordAdminMtoHarvestSchema,
    rawInput,
    handler: async ({ tx, input, session }) => {
      await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${input.order_id} FOR UPDATE`);

      const [row] = await tx
        .select({
          item: schema.orderItems,
          order: schema.orders,
        })
        .from(schema.orderItems)
        .innerJoin(schema.orders, eq(schema.orderItems.orderId, schema.orders.id))
        .where(
          and(
            eq(schema.orderItems.id, input.order_item_id),
            eq(schema.orderItems.orderId, input.order_id),
          ),
        )
        .limit(1);

      if (!row) {
        throw new Error('ORDER_ITEM_NOT_FOUND: Order item not found');
      }
      if (row.order.paymentStatus !== 'PAID' && row.order.paymentStatus !== 'PARTIALLY_REFUNDED') {
        throw new Error('MTO_ORDER_NOT_PAID: Confirm payment before recording the harvest batch.');
      }
      if (!row.item.isMadeToOrder || row.item.batchId) {
        throw new Error(
          'MTO_ITEM_NOT_AWAITING_HARVEST: This item already has a harvest batch assigned.',
        );
      }

      const maxShelfLifeDays = row.item.shelfLifeDaysSnapshot ?? 365;
      if (input.expiry_date <= input.harvest_date) {
        throw new Error('MTO_INVALID_EXPIRY_DATE: Best-before date must be after the harvest date.');
      }
      if (input.expiry_date > addDaysIso(input.harvest_date, maxShelfLifeDays)) {
        throw new Error(
          `MTO_INVALID_EXPIRY_DATE: Best-before date must be within ${maxShelfLifeDays} days of the harvest date.`,
        );
      }
      if (
        row.item.madeToOrderDispatchBySnapshot &&
        getTodayIstIso() > row.item.madeToOrderDispatchBySnapshot &&
        !input.customer_delay_approved
      ) {
        throw new Error(
          `MTO_DELAY_APPROVAL_REQUIRED: Promised dispatch date (${row.item.madeToOrderDispatchBySnapshot}) has passed. Confirm customer delay approval to proceed.`,
        );
      }

      const batchCode = input.batch_code.toUpperCase();
      const [existingBatch] = await tx
        .select({ id: schema.productBatches.id })
        .from(schema.productBatches)
        .where(eq(schema.productBatches.batchCode, batchCode))
        .limit(1);
      if (existingBatch) {
        throw new Error(`DUPLICATE_BATCH_CODE: Batch code ${batchCode} already exists. Use a unique code.`);
      }

      const [batch] = await tx
        .insert(schema.productBatches)
        .values({
          variantId: row.item.variantId,
          batchCode,
          harvestDate: input.harvest_date,
          packedDate: input.harvest_date,
          expiryDate: input.expiry_date,
          onHand: row.item.quantity,
          reserved: 0,
          status: 'ACTIVE',
        })
        .returning();
      if (!batch) throw new Error('MTO_BATCH_CREATE_FAILED');

      await tx.insert(schema.inventoryMovements).values({
        batchId: batch.id,
        deltaOnHand: row.item.quantity,
        deltaReserved: 0,
        reasonCode: 'RESTOCK',
        referenceType: 'MTO_HARVEST',
        referenceId: row.item.id,
        actorUserId: session.user.id,
        note: `Admin recorded harvest for paid order ${row.order.orderNumber}`,
      });

      const sold = await tx
        .update(schema.productBatches)
        .set({
          onHand: sql`${schema.productBatches.onHand} - ${row.item.quantity}`,
          status: 'DEPLETED',
        })
        .where(
          and(
            eq(schema.productBatches.id, batch.id),
            sql`${schema.productBatches.onHand} >= ${row.item.quantity}`,
          ),
        )
        .returning({ id: schema.productBatches.id });
      if (sold.length === 0) throw new Error('MTO_BATCH_SALE_COMMIT_FAILED');

      await tx.insert(schema.inventoryMovements).values({
        batchId: batch.id,
        deltaOnHand: -row.item.quantity,
        deltaReserved: 0,
        reasonCode: 'SALE_COMMIT',
        referenceType: 'MTO_ORDER',
        referenceId: row.order.id,
        actorUserId: session.user.id,
        note: `Harvested batch assigned to paid order ${row.order.orderNumber}`,
      });

      const assigned = await tx
        .update(schema.orderItems)
        .set({
          batchId: batch.id,
          batchCodeSnapshot: batch.batchCode,
          harvestDateSnapshot: batch.harvestDate,
        })
        .where(
          and(
            eq(schema.orderItems.id, row.item.id),
            eq(schema.orderItems.isMadeToOrder, true),
            isNull(schema.orderItems.batchId),
          ),
        )
        .returning({ id: schema.orderItems.id });
      if (assigned.length === 0) {
        throw new Error('MTO_ITEM_ALREADY_ASSIGNED: Harvest batch was already recorded.');
      }

      if (row.item.madeToOrderWindowId) {
        const [remaining] = await tx
          .select({ id: schema.orderItems.id })
          .from(schema.orderItems)
          .where(
            and(
              eq(schema.orderItems.orderId, row.order.id),
              eq(schema.orderItems.variantId, row.item.variantId),
              eq(schema.orderItems.isMadeToOrder, true),
              isNull(schema.orderItems.batchId),
            ),
          )
          .limit(1);

        if (!remaining) {
          await tx
            .update(schema.madeToOrderReservations)
            .set({ status: 'FULFILLED' })
            .where(
              and(
                eq(schema.madeToOrderReservations.orderId, row.order.id),
                eq(schema.madeToOrderReservations.variantId, row.item.variantId),
                eq(schema.madeToOrderReservations.windowId, row.item.madeToOrderWindowId),
                eq(schema.madeToOrderReservations.status, 'COMMITTED'),
              ),
            );
        }
      }

      return {
        data: {
          order_id: row.order.id,
          order_item_id: row.item.id,
          batch_id: batch.id,
          batch_code: batch.batchCode,
        },
        audit: {
          action: 'MTO_HARVEST_BATCH_RECORDED',
          entityType: 'ORDER',
          entityId: row.order.id,
          before: { order_item_id: row.item.id, batch_id: null, batch_code: null },
          after: {
            order_item_id: row.item.id,
            batch_id: batch.id,
            batch_code: batch.batchCode,
            harvest_date: batch.harvestDate,
            expiry_date: batch.expiryDate,
            quantity: row.item.quantity,
            customer_delay_approved: input.customer_delay_approved,
          },
        },
      };
    },
  });
}

/**
 * Confirms a manual UPI / Bank Transfer order after the founder verifies funds in their bank/UPI app.
 * - Locks order FOR UPDATE.
 * - Enforces PostgreSQL-level UTR uniqueness via `orders.razorpay_payment_id = 'MANUAL:<UTR>'`.
 * - Commits HELD FEFO reservations OR performs all-or-nothing stock & wallet recovery if the 24h hold expired.
 * - Issues a gap-free statutory TAX_INVOICE / EXPORT_INVOICE from fiscal_counters.
 */
export async function confirmManualOrderPayment(rawInput: unknown) {
  const result = await executeGuardedMutation({
    permission: 'payments:verify',
    schema: confirmManualPaymentSchema,
    rawInput,
    handler: async ({ tx, input, session }) => {
      const normalizedUtr = input.utr_reference.toUpperCase();
      const paymentRef = `MANUAL:${normalizedUtr}`;

      // Check duplicate UTR explicitly for a clean human-readable error before hitting unique index
      const [existingWithUtr] = await tx
        .select({ id: schema.orders.id, orderNumber: schema.orders.orderNumber })
        .from(schema.orders)
        .where(eq(schema.orders.razorpayPaymentId, paymentRef))
        .limit(1);

      if (existingWithUtr) {
        throw new Error(`DUPLICATE_UTR: Reference ${normalizedUtr} is already used on order ${existingWithUtr.orderNumber}`);
      }

      await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${input.order_id} FOR UPDATE`);
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, input.order_id))
        .limit(1);

      if (!order) {
        throw new Error('ORDER_NOT_FOUND: Order does not exist');
      }
      if (order.paymentStatus === 'PAID') {
        throw new Error('ALREADY_PAID: This order is already marked PAID');
      }
      if (order.paymentStatus !== 'PENDING' && order.paymentStatus !== 'EXPIRED') {
        throw new Error(`INVALID_STATUS: Cannot confirm payment for order in ${order.paymentStatus} state`);
      }

      const items = await tx
        .select()
        .from(schema.orderItems)
        .where(eq(schema.orderItems.orderId, order.id));

      const holds = await tx
        .select()
        .from(schema.inventoryReservations)
        .where(
          and(
            eq(schema.inventoryReservations.orderId, order.id),
            eq(schema.inventoryReservations.status, 'HELD'),
          ),
        );

      if (order.paymentStatus === 'PENDING') {
        // Normal path: commit HELD reservations deterministically in batchId order
        for (const hold of holds.sort((a, b) => a.batchId.localeCompare(b.batchId))) {
          await tx
            .update(schema.productBatches)
            .set({
              onHand: sql`${schema.productBatches.onHand} - ${hold.quantity}`,
              reserved: sql`GREATEST(0, ${schema.productBatches.reserved} - ${hold.quantity})`,
            })
            .where(eq(schema.productBatches.id, hold.batchId));

          await tx.insert(schema.inventoryMovements).values({
            batchId: hold.batchId,
            deltaOnHand: -hold.quantity,
            deltaReserved: -hold.quantity,
            reasonCode: 'SALE_COMMIT',
            referenceType: 'ORDER_MANUAL_PAYMENT',
            referenceId: order.id,
            actorUserId: session.user.id,
            note: `Manual ${input.payment_channel} verified (${normalizedUtr})`,
          });
        }

        await tx
          .update(schema.inventoryReservations)
          .set({ status: 'COMMITTED' })
          .where(
            and(
              eq(schema.inventoryReservations.orderId, order.id),
              eq(schema.inventoryReservations.status, 'HELD'),
            ),
          );
        await commitHeldMtoReservations(tx, order.id);
      } else {
        // Late manual confirmation after reservation hold expired: all-or-nothing stock & wallet verification
        const requiredByBatch = new Map<string, number>();
        for (const item of items) {
          if (item.isMadeToOrder) continue;
          if (!item.batchId) throw new Error('ORDER_ITEM_BATCH_MISSING');
          requiredByBatch.set(item.batchId, (requiredByBatch.get(item.batchId) ?? 0) + item.quantity);
        }
        const sortedBatches = Array.from(requiredByBatch.entries()).sort(([a], [b]) =>
          a.localeCompare(b),
        );

        for (const [batchId, requiredQty] of sortedBatches) {
          const rows = await tx.execute(sql`
            SELECT status, on_hand, reserved, batch_code
            FROM public.product_batches
            WHERE id = ${batchId}
            FOR UPDATE
          `);
          const row = rows.rows[0] as
            | { status: string; on_hand: number; reserved: number; batch_code: string }
            | undefined;
          if (!row || row.status !== 'ACTIVE' || Number(row.on_hand) - Number(row.reserved) < requiredQty) {
            throw new Error(
              `INSUFFICIENT_STOCK: Batch ${row?.batch_code ?? batchId} no longer has ${requiredQty} units available after hold expiry`,
            );
          }
        }

        const lateMtoPlan = await findLateMtoCapacityPlan(tx, order.id);
        if (lateMtoPlan === null) {
          throw new Error('MTO_CAPACITY_UNAVAILABLE: No open harvest window has enough capacity');
        }

        if (order.walletUsedPaise > 0) {
          if (!order.userId) {
            throw new Error('INSUFFICIENT_WALLET: Cannot re-debit wallet without user account');
          }
          await tx.execute(sql`SELECT id FROM public.users WHERE id = ${order.userId} FOR UPDATE`);
          const [bal] = await tx
            .select({
              total: sql<number>`COALESCE(SUM(${schema.customerWalletEntries.amountPaise}), 0)::bigint`,
            })
            .from(schema.customerWalletEntries)
            .where(eq(schema.customerWalletEntries.userId, order.userId));
          if (Number(bal?.total ?? 0) < order.walletUsedPaise) {
            throw new Error('INSUFFICIENT_WALLET: Customer wallet balance is too low to recover expired order');
          }
        }

        for (const [batchId, requiredQty] of sortedBatches) {
          await tx
            .update(schema.productBatches)
            .set({ onHand: sql`${schema.productBatches.onHand} - ${requiredQty}` })
            .where(eq(schema.productBatches.id, batchId));

          await tx.insert(schema.inventoryMovements).values({
            batchId,
            deltaOnHand: -requiredQty,
            deltaReserved: 0,
            reasonCode: 'SALE_COMMIT',
            referenceType: 'ORDER_MANUAL_LATE_RECOVERY',
            referenceId: order.id,
            actorUserId: session.user.id,
            note: `Late manual ${input.payment_channel} verified (${normalizedUtr})`,
          });
        }
        await commitLateMtoCapacity(tx, order.id, lateMtoPlan);
        await tx
          .update(schema.inventoryReservations)
          .set({ status: 'COMMITTED' })
          .where(
            and(
              eq(schema.inventoryReservations.orderId, order.id),
              inArray(schema.inventoryReservations.status, ['EXPIRED', 'RELEASED']),
            ),
          );

        if (order.walletUsedPaise > 0 && order.userId) {
          await tx.insert(schema.customerWalletEntries).values({
            userId: order.userId,
            entryType: 'ORDER_REDEMPTION',
            amountPaise: -order.walletUsedPaise,
            referenceType: 'ORDER_MANUAL_LATE_RECOVERY',
            referenceId: order.id,
          });
        }
      }

      const nextFulfillment = order.isExport ? 'BATCHED_FOR_EXPORT' : 'UNFULFILLED';
      const now = new Date();
      await tx
        .update(schema.orders)
        .set({
          paymentStatus: 'PAID',
          fulfillmentStatus: nextFulfillment,
          paymentMethod: input.payment_channel,
          razorpayPaymentId: paymentRef,
          paidAt: now,
        })
        .where(eq(schema.orders.id, order.id));

      await tx
        .update(schema.vendorOrders)
        .set({
          paymentStatus: 'PAID',
          fulfillmentStatus: nextFulfillment,
        })
        .where(eq(schema.vendorOrders.orderId, order.id));

      // Issue gap-free statutory invoice if one does not already exist
      const [existingInvoice] = await tx
        .select({ documentNumber: schema.invoicesAndCreditNotes.documentNumber })
        .from(schema.invoicesAndCreditNotes)
        .where(eq(schema.invoicesAndCreditNotes.orderId, order.id))
        .limit(1);

      let documentNumber = existingInvoice?.documentNumber ?? null;
      if (!documentNumber) {
        const env = getEnv();
        const docType = order.isExport ? 'EXPORT_INVOICE' : 'TAX_INVOICE';
        const issued = await nextStatutoryDocumentNumber(tx, docType);
        documentNumber = issued.documentNumber;

        const shippingState = String((order.shippingAddressJson as { state?: string })?.state ?? '');
        const totals = calculateInvoiceTaxTotals({
          items,
          shippingFeePaise: order.shippingFeePaise,
          shippingGstRateBps: order.shippingGstRateBps,
          shippingTaxPaise: order.shippingTaxPaise,
          originState: '37',
          destinationState: shippingState,
          isExport: order.isExport,
        });

        await tx.insert(schema.invoicesAndCreditNotes).values({
          documentType: docType,
          documentNumber,
          fiscalYear: issued.fiscalYear,
          orderId: order.id,
          destinationCountryCode: order.destinationCountryCode,
          placeOfSupplyState: shippingState || order.destinationCountryCode,
          placeOfSupplyStateCode: order.isExport ? null : resolveGstStateCode(shippingState),
          originState: 'Andhra Pradesh',
          originStateCode: '37',
          iecCode: order.isExport ? (env.EXPORT_IEC_CODE ?? null) : null,
          lutNumber: order.isExport ? (env.EXPORT_LUT_NUMBER ?? null) : null,
          taxableTotalPaise: totals.taxableTotalPaise,
          cgstTotalPaise: totals.cgstTotalPaise,
          sgstTotalPaise: totals.sgstTotalPaise,
          igstTotalPaise: totals.igstTotalPaise,
          grandTotalPaise: order.grandTotalPaise,
          pdfR2Key: `invoices/${issued.fiscalYear}/${documentNumber.replace(/\//g, '-')}.pdf`,
          commercialInvoiceR2Key: order.isExport
            ? `invoices/${issued.fiscalYear}/${documentNumber.replace(/\//g, '-')}-commercial.pdf`
            : null,
        });
      }

      const [outboxEvent] = await tx
        .insert(schema.domainOutboxEvents)
        .values({
          eventName: 'order/paid',
          aggregateType: 'ORDER',
          aggregateId: order.id,
          payloadJson: {
            order_id: order.id,
            order_number: order.orderNumber,
            document_number: documentNumber,
            is_export: order.isExport,
            payment_channel: input.payment_channel,
            utr_reference: normalizedUtr,
          },
        })
        .returning({ id: schema.domainOutboxEvents.id });

      return {
        data: {
          order_id: order.id,
          order_number: order.orderNumber,
          document_number: documentNumber,
          payment_ref: paymentRef,
          outbox_event_id: outboxEvent?.id ?? null,
        },
        audit: {
          action: 'MANUAL_PAYMENT_CONFIRMED',
          entityType: 'ORDER',
          entityId: order.id,
          before: { payment_status: order.paymentStatus, fulfillment_status: order.fulfillmentStatus },
          after: {
            payment_status: 'PAID',
            fulfillment_status: nextFulfillment,
            payment_method: input.payment_channel,
            utr_reference: normalizedUtr,
            document_number: documentNumber,
            note: input.note ?? null,
          },
        },
      };
    },
  });

  if (result.ok && result.data.outbox_event_id) {
    scheduleOutboxFlush([result.data.outbox_event_id]);
  }
  return result;
}

/**
 * Cancels an unpaid PENDING order, releasing all HELD FEFO inventory reservations and reversing held wallet credits.
 */
export async function cancelUnpaidOrder(rawInput: unknown) {
  const result = await executeGuardedMutation({
    permission: 'payments:verify',
    schema: cancelUnpaidOrderSchema,
    rawInput,
    handler: async ({ tx, input, session }) => {
      await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${input.order_id} FOR UPDATE`);
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, input.order_id))
        .limit(1);

      if (!order) {
        throw new Error('ORDER_NOT_FOUND: Order does not exist');
      }
      if (order.paymentStatus !== 'PENDING') {
        throw new Error(`INVALID_STATUS: Only PENDING unpaid orders can be cancelled (current: ${order.paymentStatus})`);
      }

      const holds = await tx
        .select()
        .from(schema.inventoryReservations)
        .where(
          and(
            eq(schema.inventoryReservations.orderId, order.id),
            eq(schema.inventoryReservations.status, 'HELD'),
          ),
        );

      for (const hold of holds.sort((a, b) => a.batchId.localeCompare(b.batchId))) {
        await tx
          .update(schema.productBatches)
          .set({ reserved: sql`GREATEST(0, ${schema.productBatches.reserved} - ${hold.quantity})` })
          .where(eq(schema.productBatches.id, hold.batchId));

        await tx.insert(schema.inventoryMovements).values({
          batchId: hold.batchId,
          deltaOnHand: 0,
          deltaReserved: -hold.quantity,
          reasonCode: 'RELEASE',
          referenceType: 'ORDER_CANCELLED_UNPAID',
          referenceId: order.id,
          actorUserId: session.user.id,
          note: input.reason,
        });
      }

      if (holds.length > 0) {
        await tx
          .update(schema.inventoryReservations)
          .set({ status: 'RELEASED' })
          .where(
            and(
              eq(schema.inventoryReservations.orderId, order.id),
              eq(schema.inventoryReservations.status, 'HELD'),
            ),
          );
      }
      await releaseHeldMtoReservations(tx, order.id, 'RELEASED');

      if (order.walletUsedPaise > 0 && order.userId) {
        await tx.insert(schema.customerWalletEntries).values({
          userId: order.userId,
          entryType: 'ORDER_REVERSAL',
          amountPaise: order.walletUsedPaise,
          referenceType: 'ORDER_CANCELLED_UNPAID',
          referenceId: order.id,
        });
      }

      // Release any held coupon redemption so the customer isn't locked out of single-use promos
      const cancelledRedemptions = await tx
        .delete(schema.promotionRedemptions)
        .where(eq(schema.promotionRedemptions.orderId, order.id))
        .returning({ promotionId: schema.promotionRedemptions.promotionId });

      for (const r of cancelledRedemptions) {
        await tx
          .update(schema.promotions)
          .set({ currentUses: sql`GREATEST(0, ${schema.promotions.currentUses} - 1)` })
          .where(eq(schema.promotions.id, r.promotionId));
      }

      const cancelAttr = (order.attributionJson ?? {}) as Record<string, unknown>;
      const submittedUtr =
        typeof cancelAttr.manual_utr_submitted === 'string'
          ? cancelAttr.manual_utr_submitted
          : null;

      await tx
        .update(schema.orders)
        .set({
          paymentStatus: 'EXPIRED',
          fulfillmentStatus: 'CANCELLED',
          attributionJson: {
            ...cancelAttr,
            cancelled_by_admin_at: new Date().toISOString(),
          } as typeof schema.orders.$inferInsert.attributionJson,
        })
        .where(eq(schema.orders.id, order.id));

      await tx
        .update(schema.vendorOrders)
        .set({
          paymentStatus: 'EXPIRED',
          fulfillmentStatus: 'CANCELLED',
        })
        .where(eq(schema.vendorOrders.orderId, order.id));

      const [outboxEvent] = await tx
        .insert(schema.domainOutboxEvents)
        .values({
          eventName: 'order/cancelled',
          aggregateType: 'ORDER',
          aggregateId: order.id,
          payloadJson: {
            order_id: order.id,
            order_number: order.orderNumber,
            reason: input.reason,
            expired_automatically: false,
            submitted_utr: submittedUtr,
            marked_paid: cancelAttr.manual_payment_marked_paid === true,
          },
        })
        .returning({ id: schema.domainOutboxEvents.id });

      return {
        data: {
          order_id: order.id,
          order_number: order.orderNumber,
          outbox_event_id: outboxEvent?.id ?? null,
        },
        audit: {
          action: 'UNPAID_ORDER_CANCELLED',
          entityType: 'ORDER',
          entityId: order.id,
          before: { payment_status: order.paymentStatus, fulfillment_status: order.fulfillmentStatus },
          after: { payment_status: 'EXPIRED', fulfillment_status: 'CANCELLED', reason: input.reason },
        },
      };
    },
  });

  if (result.ok && result.data.outbox_event_id) {
    scheduleOutboxFlush([result.data.outbox_event_id]);
  }
  return result;
}

/**
 * Records a manual courier dispatch (India Post, DTDC, Blue Dart, Delhivery, Local Rider, etc.)
 * into the real `shipments` + `shipment_events` tables so `/track` shows live AWB tracking immediately.
 */
export async function dispatchOrderManually(rawInput: unknown) {
  const result = await executeGuardedMutation({
    permission: 'orders:fulfill',
    schema: manualDispatchSchema,
    rawInput,
    handler: async ({ tx, input, session }) => {
      await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${input.order_id} FOR UPDATE`);
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, input.order_id))
        .limit(1);

      if (!order) {
        throw new Error('ORDER_NOT_FOUND: Order does not exist');
      }
      if (order.paymentStatus !== 'PAID' && order.paymentStatus !== 'PARTIALLY_REFUNDED') {
        throw new Error(`UNPAID_ORDER: Confirm payment before dispatching (status: ${order.paymentStatus})`);
      }
      if (
        order.fulfillmentStatus === 'CANCELLED' ||
        order.fulfillmentStatus === 'DELIVERED' ||
        order.fulfillmentStatus === 'RTO' ||
        order.fulfillmentStatus === 'SHIPPED'
      ) {
        throw new Error(
          `INVALID_FULFILLMENT_STATUS: Order is already ${order.fulfillmentStatus} and cannot be dispatched again.`,
        );
      }

      const [items, vos] = await Promise.all([
        tx.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
        tx.select().from(schema.vendorOrders).where(eq(schema.vendorOrders.orderId, order.id)),
      ]);

      const dispatchPlan = resolveMultiVendorDispatchPlan(vos, input.vendor_order_id);
      const targetVoIds = new Set(dispatchPlan.targetVos.map((vo) => vo.id));
      const targetItems = items.filter((item) => targetVoIds.has(item.vendorOrderId));

      // Auto-record today's harvest batch ONLY for Made-to-Order items in the dispatched scope,
      // keeping full batch traceability without prematurely stamping unshipped vendor sub-orders.
      const autoRecordedBatches: Array<{ order_item_id: string; batch_code: string }> = [];
      if (hasUnharvestedMadeToOrderItem(targetItems)) {
        const todayIst = getTodayIstIso();
        const unharvested = targetItems.filter((item) => item.isMadeToOrder && !item.batchId);

        for (let idx = 0; idx < unharvested.length; idx++) {
          const item = unharvested[idx]!;
          const shelfLifeDays = item.shelfLifeDaysSnapshot ?? 7;
          const expiryDate = addDaysIso(todayIst, shelfLifeDays);
          let candidateCode = suggestHarvestBatchCode({
            sku: item.skuSnapshot,
            harvestDateIso: todayIst,
            orderNumber: order.orderNumber,
            itemIndex: idx,
          });

          const [collision] = await tx
            .select({ id: schema.productBatches.id })
            .from(schema.productBatches)
            .where(eq(schema.productBatches.batchCode, candidateCode))
            .limit(1);
          if (collision) {
            candidateCode = `${candidateCode}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
          }

          const [batch] = await tx
            .insert(schema.productBatches)
            .values({
              variantId: item.variantId,
              batchCode: candidateCode,
              harvestDate: todayIst,
              packedDate: todayIst,
              expiryDate,
              onHand: 0,
              reserved: 0,
              status: 'DEPLETED',
            })
            .returning();

          if (batch) {
            await tx.insert(schema.inventoryMovements).values([
              {
                batchId: batch.id,
                deltaOnHand: item.quantity,
                deltaReserved: 0,
                reasonCode: 'RESTOCK',
                referenceType: 'MTO_HARVEST',
                referenceId: item.id,
                actorUserId: session.user.id,
                note: `Auto-recorded harvest on dispatch for ${order.orderNumber}`,
              },
              {
                batchId: batch.id,
                deltaOnHand: -item.quantity,
                deltaReserved: 0,
                reasonCode: 'SALE_COMMIT',
                referenceType: 'MTO_ORDER',
                referenceId: order.id,
                actorUserId: session.user.id,
                note: `Auto-assigned harvest batch on dispatch for ${order.orderNumber}`,
              },
            ]);

            await tx
              .update(schema.orderItems)
              .set({
                batchId: batch.id,
                batchCodeSnapshot: batch.batchCode,
                harvestDateSnapshot: batch.harvestDate,
              })
              .where(
                and(
                  eq(schema.orderItems.id, item.id),
                  eq(schema.orderItems.isMadeToOrder, true),
                  isNull(schema.orderItems.batchId),
                ),
              );

            if (item.madeToOrderWindowId) {
              await tx
                .update(schema.madeToOrderReservations)
                .set({ status: 'FULFILLED' })
                .where(
                  and(
                    eq(schema.madeToOrderReservations.orderId, order.id),
                    eq(schema.madeToOrderReservations.variantId, item.variantId),
                    eq(schema.madeToOrderReservations.windowId, item.madeToOrderWindowId),
                    eq(schema.madeToOrderReservations.status, 'COMMITTED'),
                  ),
                );
            }

            autoRecordedBatches.push({ order_item_id: item.id, batch_code: batch.batchCode });
          }
        }
      }

      const variantIds = Array.from(new Set(targetItems.map((i) => i.variantId)));
      const variants =
        variantIds.length > 0
          ? await tx
              .select({
                id: schema.productVariants.id,
                grossWeightGrams: schema.productVariants.grossWeightGrams,
                lengthCm: schema.productVariants.lengthCm,
                widthCm: schema.productVariants.widthCm,
                heightCm: schema.productVariants.heightCm,
              })
              .from(schema.productVariants)
              .where(inArray(schema.productVariants.id, variantIds))
          : [];
      const variantMap = new Map(variants.map((v) => [v.id, v]));

      let deadWeightGrams = 0;
      let maxL = 15;
      let maxW = 15;
      let totalH = 0;
      for (const item of targetItems) {
        const v = variantMap.get(item.variantId);
        deadWeightGrams += (v?.grossWeightGrams ?? 500) * item.quantity;
        maxL = Math.max(maxL, v?.lengthCm ?? 15);
        maxW = Math.max(maxW, v?.widthCm ?? 15);
        totalH += (v?.heightCm ?? 10) * item.quantity;
      }
      deadWeightGrams = Math.max(100, deadWeightGrams);
      const boxHeight = Math.min(100, Math.max(10, totalH));

      const now = new Date();
      const isLocalRider = input.dispatch_type === 'LOCAL_RIDER';
      const orderSuffix = order.orderNumber.split('-').pop() ?? order.id.slice(0, 6).toUpperCase();
      const subSuffix =
        dispatchPlan.isPartial && dispatchPlan.targetVos.length === 1
          ? `-${dispatchPlan.targetVos[0]!.subOrderNumber.split('-').pop() ?? 'V'}`
          : dispatchPlan.isPartial && dispatchPlan.targetVos.length > 1
            ? `-HUB-${dispatchPlan.targetVos.length}V`
            : '';
      const resolvedAwb =
        input.awb_code && input.awb_code.trim().length >= 3
          ? input.awb_code.trim()
          : `LOCAL-${orderSuffix}${subSuffix}`;
      const cleanedRiderPhone = input.rider_phone?.trim() || '';
      const displayCourierName =
        isLocalRider && cleanedRiderPhone
          ? `${input.courier_name} (${cleanedRiderPhone})`
          : input.courier_name;
      const shipmentProvider = isLocalRider ? 'LOCAL_RIDER' : 'MANUAL';
      const initialShipmentStatus = isLocalRider ? 'OUT_FOR_DELIVERY' : 'IN_TRANSIT';

      const [shipment] = await tx
        .insert(schema.shipments)
        .values({
          orderId: order.id,
          vendorOrderId: dispatchPlan.shipmentVendorOrderId,
          exportBatchId: order.exportBatchId,
          isInternational: order.isExport,
          originType: dispatchPlan.originType,
          provider: shipmentProvider,
          awbCode: resolvedAwb,
          courierName: displayCourierName,
          status: initialShipmentStatus,
          deadWeightGrams,
          lengthCm: maxL,
          widthCm: maxW,
          heightCm: boxHeight,
          billedWeightGrams: deadWeightGrams,
          shippingCostPaise: input.shipping_cost_paise,
          trackingUrl: input.tracking_url || null,
          manifestedAt: now,
        })
        .returning();

      await tx.insert(schema.shipmentEvents).values({
        shipmentId: shipment!.id,
        status: initialShipmentStatus,
        location: isLocalRider
          ? input.delivery_note?.trim() || 'Assigned to local farm rider'
          : dispatchPlan.originType === 'VENDOR'
            ? 'Dispatched directly by village producer'
            : 'First Rain Farms Dispatch Hub',
        rawPayload: {
          source: isLocalRider ? 'LOCAL_RIDER_DISPATCH' : 'MANUAL_ADMIN_DISPATCH',
          dispatch_type: input.dispatch_type,
          vendor_order_id: dispatchPlan.shipmentVendorOrderId,
          is_partial: dispatchPlan.isPartial,
          courier_name: displayCourierName,
          rider_phone: cleanedRiderPhone || null,
          delivery_note: input.delivery_note?.trim() || null,
          awb_code: resolvedAwb,
        },
        occurredAt: now,
      });

      await tx
        .update(schema.vendorOrders)
        .set({ fulfillmentStatus: 'SHIPPED' })
        .where(
          and(
            eq(schema.vendorOrders.orderId, order.id),
            inArray(
              schema.vendorOrders.id,
              dispatchPlan.targetVos.map((vo) => vo.id),
            ),
          ),
        );

      await tx
        .update(schema.orders)
        .set({ fulfillmentStatus: dispatchPlan.nextParentFulfillmentStatus })
        .where(eq(schema.orders.id, order.id));

      const [outboxEvent] = await tx
        .insert(schema.domainOutboxEvents)
        .values({
          eventName: 'shipment/dispatched',
          aggregateType: 'ORDER',
          aggregateId: order.id,
          payloadJson: {
            order_id: order.id,
            order_number: order.orderNumber,
            shipment_id: shipment!.id,
            vendor_order_id: dispatchPlan.shipmentVendorOrderId,
            vendor_order_ids: dispatchPlan.targetVos.map((vo) => vo.id),
            is_partial: dispatchPlan.isPartial,
            dispatch_type: input.dispatch_type,
            courier_name: displayCourierName,
            awb_code: resolvedAwb,
            tracking_url: input.tracking_url || null,
            delivery_note: input.delivery_note?.trim() || null,
          },
        })
        .returning({ id: schema.domainOutboxEvents.id });

      return {
        data: {
          order_id: order.id,
          order_number: order.orderNumber,
          shipment_id: shipment!.id,
          vendor_order_id: dispatchPlan.shipmentVendorOrderId,
          is_partial: dispatchPlan.isPartial,
          fulfillment_status: dispatchPlan.nextParentFulfillmentStatus,
          dispatch_type: input.dispatch_type,
          courier_name: displayCourierName,
          awb_code: resolvedAwb,
          outbox_event_id: outboxEvent?.id ?? null,
        },
        audit: {
          action: isLocalRider ? 'ORDER_DISPATCHED_LOCAL_RIDER' : 'ORDER_DISPATCHED_MANUAL',
          entityType: 'ORDER',
          entityId: order.id,
          before: { fulfillment_status: order.fulfillmentStatus },
          after: {
            fulfillment_status: dispatchPlan.nextParentFulfillmentStatus,
            shipment_id: shipment!.id,
            vendor_order_ids: dispatchPlan.targetVos.map((vo) => vo.id),
            is_partial: dispatchPlan.isPartial,
            provider: shipmentProvider,
            courier_name: displayCourierName,
            awb_code: resolvedAwb,
            rider_phone: cleanedRiderPhone || null,
            delivery_note: input.delivery_note?.trim() || null,
            tracking_url: input.tracking_url || null,
            shipping_cost_paise: input.shipping_cost_paise,
            auto_recorded_batches: autoRecordedBatches,
          },
        },
      };
    },
  });

  if (result.ok && result.data.outbox_event_id) {
    scheduleOutboxFlush([result.data.outbox_event_id]);
  }
  return result;
}

/**
 * Marks a dispatched order as DELIVERED and starts the 48-hour vendor settlement clock
 * for domestic orders (export orders settle on HUB_QC_PASSED).
 */
export async function markOrderDelivered(rawInput: unknown) {
  const result = await executeGuardedMutation({
    permission: 'orders:fulfill',
    schema: markDeliveredSchema,
    rawInput,
    handler: async ({ tx, input }) => {
      await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${input.order_id} FOR UPDATE`);
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, input.order_id))
        .limit(1);

      if (!order) {
        throw new Error('ORDER_NOT_FOUND: Order does not exist');
      }
      if (order.paymentStatus !== 'PAID' && order.paymentStatus !== 'PARTIALLY_REFUNDED') {
        throw new Error(`UNPAID_ORDER: Cannot mark an unpaid order delivered (${order.paymentStatus})`);
      }
      if (order.fulfillmentStatus === 'DELIVERED') {
        throw new Error('ALREADY_DELIVERED: This order is already marked DELIVERED.');
      }
      if (order.fulfillmentStatus === 'CANCELLED' || order.fulfillmentStatus === 'RTO') {
        throw new Error(
          `INVALID_FULFILLMENT_STATUS: Cannot mark a ${order.fulfillmentStatus} order as delivered.`,
        );
      }

      const now = new Date();
      const settlementEligibleAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);

      const [vos, orderShipments] = await Promise.all([
        tx.select().from(schema.vendorOrders).where(eq(schema.vendorOrders.orderId, order.id)),
        tx
          .select()
          .from(schema.shipments)
          .where(eq(schema.shipments.orderId, order.id))
          .orderBy(desc(schema.shipments.createdAt)),
      ]);

      const deliveryPlan = resolveMultiVendorDeliveryPlan(vos, input.vendor_order_id);
      const targetVoIds = new Set(deliveryPlan.targetVos.map((vo) => vo.id));

      // Update matching shipment(s): if scoped to one sub-order, match its shipment first;
      // otherwise mark all open shipments on the order delivered.
      const shipmentsToDeliver = input.vendor_order_id
        ? (() => {
            const direct = orderShipments.find(
              (s) => s.vendorOrderId === input.vendor_order_id && s.status !== 'DELIVERED',
            );
            if (direct) return [direct];
            if (deliveryPlan.allDelivered) {
              const hub = orderShipments.find(
                (s) => s.vendorOrderId === null && s.status !== 'DELIVERED',
              );
              return hub ? [hub] : [];
            }
            return [];
          })()
        : orderShipments.filter(
            (s) =>
              s.status !== 'DELIVERED' &&
              s.status !== 'CANCELLED' &&
              (s.vendorOrderId === null || targetVoIds.has(s.vendorOrderId)),
          );

      for (const ship of shipmentsToDeliver) {
        await tx
          .update(schema.shipments)
          .set({ status: 'DELIVERED' })
          .where(eq(schema.shipments.id, ship.id));

        await tx.insert(schema.shipmentEvents).values({
          shipmentId: ship.id,
          status: 'DELIVERED',
          location: input.location ?? 'Delivered to customer',
          rawPayload: {
            source: 'MANUAL_ADMIN_DELIVERED',
            vendor_order_id: input.vendor_order_id ?? null,
          },
          occurredAt: now,
        });
      }

      const primaryShipment = shipmentsToDeliver[0] ?? orderShipments[0] ?? null;

      await tx
        .update(schema.vendorOrders)
        .set({
          fulfillmentStatus: 'DELIVERED',
          deliveredAt: now,
          ...(order.isExport ? {} : { settlementEligibleAt }),
        })
        .where(
          and(
            eq(schema.vendorOrders.orderId, order.id),
            inArray(
              schema.vendorOrders.id,
              deliveryPlan.targetVos.map((vo) => vo.id),
            ),
          ),
        );

      await tx
        .update(schema.orders)
        .set({ fulfillmentStatus: deliveryPlan.nextParentFulfillmentStatus })
        .where(eq(schema.orders.id, order.id));

      const [outboxEvent] = await tx
        .insert(schema.domainOutboxEvents)
        .values({
          eventName: 'shipment/delivered',
          aggregateType: 'ORDER',
          aggregateId: order.id,
          payloadJson: {
            order_id: order.id,
            order_number: order.orderNumber,
            shipment_id: primaryShipment?.id ?? null,
            awb: primaryShipment?.awbCode ?? null,
            vendor_order_id: deliveryPlan.outboxVendorOrderId,
            vendor_order_ids: deliveryPlan.targetVos.map((vo) => vo.id),
            all_delivered: deliveryPlan.allDelivered,
            delivered_at: now.toISOString(),
          },
        })
        .returning({ id: schema.domainOutboxEvents.id });

      return {
        data: {
          order_id: order.id,
          order_number: order.orderNumber,
          fulfillment_status: deliveryPlan.nextParentFulfillmentStatus,
          all_delivered: deliveryPlan.allDelivered,
          vendor_order_id: deliveryPlan.outboxVendorOrderId,
          delivered_at: now.toISOString(),
          outbox_event_id: outboxEvent?.id ?? null,
        },
        audit: {
          action: 'ORDER_DELIVERED_MANUAL',
          entityType: 'ORDER',
          entityId: order.id,
          before: { fulfillment_status: order.fulfillmentStatus },
          after: {
            fulfillment_status: deliveryPlan.nextParentFulfillmentStatus,
            all_delivered: deliveryPlan.allDelivered,
            vendor_order_ids: deliveryPlan.targetVos.map((vo) => vo.id),
            delivered_at: now.toISOString(),
            shipment_id: primaryShipment?.id ?? null,
          },
        },
      };
    },
  });

  if (result.ok && result.data.outbox_event_id) {
    scheduleOutboxFlush([result.data.outbox_event_id]);
  }
  return result;
}
