import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { nextStatutoryDocumentNumber } from '@/lib/checkout/engine';
import {
  commitHeldMtoReservations,
  commitLateMtoCapacity,
  findLateMtoCapacityPlan,
  releaseHeldMtoReservations,
} from '@/lib/checkout/made-to-order';
import { hasUnharvestedMadeToOrderItem } from '@/lib/checkout/made-to-order-rules';
import { schema } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';
import { resolveGstStateCode } from '@/lib/tax/gst';

const confirmManualPaymentSchema = z.object({
  order_id: z.string().uuid(),
  utr_reference: z
    .string()
    .trim()
    .min(4, 'Enter the UPI UTR or bank transaction reference')
    .max(60)
    .regex(/^[A-Za-z0-9._-]+$/, 'Reference should contain only letters, numbers, dots, or hyphens'),
  payment_channel: z.enum(['MANUAL_UPI', 'MANUAL_BANK']).default('MANUAL_UPI'),
  note: z.string().trim().max(200).optional(),
});

const cancelUnpaidOrderSchema = z.object({
  order_id: z.string().uuid(),
  reason: z.string().trim().min(3).max(200).default('Payment not received'),
});

const manualDispatchSchema = z.object({
  order_id: z.string().uuid(),
  courier_name: z.string().trim().min(2).max(100),
  awb_code: z.string().trim().min(3).max(100),
  tracking_url: z
    .string()
    .trim()
    .url('Enter a valid https:// tracking URL')
    .optional()
    .or(z.literal('')),
  shipping_cost_paise: z.number().int().min(0).max(50_000_000).default(0),
});

const markDeliveredSchema = z.object({
  order_id: z.string().uuid(),
  location: z.string().trim().max(150).optional(),
});

/**
 * Confirms a manual UPI / Bank Transfer order after the founder verifies funds in their bank/UPI app.
 * - Locks order FOR UPDATE.
 * - Enforces PostgreSQL-level UTR uniqueness via `orders.razorpay_payment_id = 'MANUAL:<UTR>'`.
 * - Commits HELD FEFO reservations OR performs all-or-nothing stock & wallet recovery if the 24h hold expired.
 * - Issues a gap-free statutory TAX_INVOICE / EXPORT_INVOICE from fiscal_counters.
 */
export async function confirmManualOrderPayment(rawInput: unknown) {
  return executeGuardedMutation({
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
        const taxableSum = items.reduce((s, i) => s + i.taxableValuePaise, 0);
        const cgstSum = items.reduce((s, i) => s + i.cgstPaise, 0);
        const sgstSum = items.reduce((s, i) => s + i.sgstPaise, 0);
        const igstSum = items.reduce((s, i) => s + i.igstPaise, 0);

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
          taxableTotalPaise: taxableSum,
          cgstTotalPaise: cgstSum,
          sgstTotalPaise: sgstSum,
          igstTotalPaise: igstSum,
          grandTotalPaise: order.grandTotalPaise,
          pdfR2Key: `invoices/${issued.fiscalYear}/${documentNumber.replace(/\//g, '-')}.pdf`,
          commercialInvoiceR2Key: order.isExport
            ? `invoices/${issued.fiscalYear}/${documentNumber.replace(/\//g, '-')}-commercial.pdf`
            : null,
        });
      }

      await tx.insert(schema.domainOutboxEvents).values({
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
      });

      return {
        data: {
          order_id: order.id,
          order_number: order.orderNumber,
          document_number: documentNumber,
          payment_ref: paymentRef,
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
}

/**
 * Cancels an unpaid PENDING order, releasing all HELD FEFO inventory reservations and reversing held wallet credits.
 */
export async function cancelUnpaidOrder(rawInput: unknown) {
  return executeGuardedMutation({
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

      await tx
        .update(schema.orders)
        .set({
          paymentStatus: 'EXPIRED',
          fulfillmentStatus: 'CANCELLED',
        })
        .where(eq(schema.orders.id, order.id));

      await tx
        .update(schema.vendorOrders)
        .set({
          paymentStatus: 'EXPIRED',
          fulfillmentStatus: 'CANCELLED',
        })
        .where(eq(schema.vendorOrders.orderId, order.id));

      return {
        data: { order_id: order.id, order_number: order.orderNumber },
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
}

/**
 * Records a manual courier dispatch (India Post, DTDC, Blue Dart, Delhivery, Local Rider, etc.)
 * into the real `shipments` + `shipment_events` tables so `/track` shows live AWB tracking immediately.
 */
export async function dispatchOrderManually(rawInput: unknown) {
  return executeGuardedMutation({
    permission: 'orders:fulfill',
    schema: manualDispatchSchema,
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
        throw new Error(`UNPAID_ORDER: Confirm payment before dispatching (status: ${order.paymentStatus})`);
      }

      const [items, vos] = await Promise.all([
        tx.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
        tx.select().from(schema.vendorOrders).where(eq(schema.vendorOrders.orderId, order.id)),
      ]);
      if (hasUnharvestedMadeToOrderItem(items)) {
        throw new Error('MTO_BATCH_REQUIRED: Record the actual harvest batch before dispatch.');
      }

      const variantIds = Array.from(new Set(items.map((i) => i.variantId)));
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
      for (const item of items) {
        const v = variantMap.get(item.variantId);
        deadWeightGrams += (v?.grossWeightGrams ?? 500) * item.quantity;
        maxL = Math.max(maxL, v?.lengthCm ?? 15);
        maxW = Math.max(maxW, v?.widthCm ?? 15);
        totalH += (v?.heightCm ?? 10) * item.quantity;
      }
      deadWeightGrams = Math.max(100, deadWeightGrams);
      const boxHeight = Math.min(100, Math.max(10, totalH));

      const now = new Date();
      const [shipment] = await tx
        .insert(schema.shipments)
        .values({
          orderId: order.id,
          vendorOrderId: vos[0]?.id ?? null,
          exportBatchId: order.exportBatchId,
          isInternational: order.isExport,
          originType: 'HUB',
          provider: 'MANUAL',
          awbCode: input.awb_code,
          courierName: input.courier_name,
          status: 'IN_TRANSIT',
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
        status: 'IN_TRANSIT',
        location: 'First Rain Farms Dispatch Hub',
        rawPayload: {
          source: 'MANUAL_ADMIN_DISPATCH',
          courier_name: input.courier_name,
          awb_code: input.awb_code,
        },
        occurredAt: now,
      });

      await tx
        .update(schema.orders)
        .set({ fulfillmentStatus: 'SHIPPED' })
        .where(eq(schema.orders.id, order.id));

      await tx
        .update(schema.vendorOrders)
        .set({ fulfillmentStatus: 'SHIPPED' })
        .where(eq(schema.vendorOrders.orderId, order.id));

      return {
        data: {
          order_id: order.id,
          order_number: order.orderNumber,
          shipment_id: shipment!.id,
          courier_name: input.courier_name,
          awb_code: input.awb_code,
        },
        audit: {
          action: 'ORDER_DISPATCHED_MANUAL',
          entityType: 'ORDER',
          entityId: order.id,
          before: { fulfillment_status: order.fulfillmentStatus },
          after: {
            fulfillment_status: 'SHIPPED',
            shipment_id: shipment!.id,
            courier_name: input.courier_name,
            awb_code: input.awb_code,
            tracking_url: input.tracking_url || null,
            shipping_cost_paise: input.shipping_cost_paise,
          },
        },
      };
    },
  });
}

/**
 * Marks a dispatched order as DELIVERED and starts the 48-hour vendor settlement clock
 * for domestic orders (export orders settle on HUB_QC_PASSED).
 */
export async function markOrderDelivered(rawInput: unknown) {
  return executeGuardedMutation({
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

      const now = new Date();
      const settlementEligibleAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);

      const [latestShipment] = await tx
        .select()
        .from(schema.shipments)
        .where(eq(schema.shipments.orderId, order.id))
        .orderBy(desc(schema.shipments.createdAt))
        .limit(1);

      if (latestShipment) {
        await tx
          .update(schema.shipments)
          .set({ status: 'DELIVERED' })
          .where(eq(schema.shipments.id, latestShipment.id));

        await tx.insert(schema.shipmentEvents).values({
          shipmentId: latestShipment.id,
          status: 'DELIVERED',
          location: input.location ?? 'Delivered to customer',
          rawPayload: { source: 'MANUAL_ADMIN_DELIVERED' },
          occurredAt: now,
        });
      }

      await tx
        .update(schema.orders)
        .set({ fulfillmentStatus: 'DELIVERED' })
        .where(eq(schema.orders.id, order.id));

      await tx
        .update(schema.vendorOrders)
        .set({
          fulfillmentStatus: 'DELIVERED',
          deliveredAt: now,
          ...(order.isExport ? {} : { settlementEligibleAt }),
        })
        .where(eq(schema.vendorOrders.orderId, order.id));

      await tx.insert(schema.domainOutboxEvents).values({
        eventName: 'shipment/delivered',
        aggregateType: 'ORDER',
        aggregateId: order.id,
        payloadJson: {
          order_id: order.id,
          order_number: order.orderNumber,
          delivered_at: now.toISOString(),
        },
      });

      return {
        data: { order_id: order.id, order_number: order.orderNumber, delivered_at: now.toISOString() },
        audit: {
          action: 'ORDER_DELIVERED_MANUAL',
          entityType: 'ORDER',
          entityId: order.id,
          before: { fulfillment_status: order.fulfillmentStatus },
          after: {
            fulfillment_status: 'DELIVERED',
            delivered_at: now.toISOString(),
            shipment_id: latestShipment?.id ?? null,
          },
        },
      };
    },
  });
}
