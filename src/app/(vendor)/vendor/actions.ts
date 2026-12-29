'use server';

import { and, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { schema } from '@/lib/db';
import { scheduleOutboxFlush } from '@/lib/notifications/outbox-dispatcher';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

const advanceVendorOrderSchema = z.object({
  vendor_order_id: z.string().uuid(),
  next_status: z.enum(['PACKING', 'READY_TO_SHIP']),
});

/**
 * Strictly vendor_id-scoped fulfillment update: a producer can NEVER mutate another producer's order.
 */
export async function advanceVendorOrderStatusAction(formData: FormData) {
  const vendorOrderId = String(formData.get('vendor_order_id') ?? '');
  const result = await executeGuardedMutation({
    permission: 'orders:fulfill',
    requireVendor: true,
    schema: advanceVendorOrderSchema,
    rawInput: {
      vendor_order_id: vendorOrderId,
      next_status: formData.get('next_status'),
    },
    handler: async ({ tx, input, vendorId }) => {
      await tx.execute(
        sql`SELECT id FROM public.vendor_orders WHERE id = ${input.vendor_order_id} AND vendor_id = ${vendorId!} FOR UPDATE`,
      );
      const [vo] = await tx
        .select({
          id: schema.vendorOrders.id,
          orderId: schema.vendorOrders.orderId,
          subOrderNumber: schema.vendorOrders.subOrderNumber,
          paymentStatus: schema.vendorOrders.paymentStatus,
          fulfillmentStatus: schema.vendorOrders.fulfillmentStatus,
          vendorName: schema.vendors.businessName,
        })
        .from(schema.vendorOrders)
        .innerJoin(schema.vendors, eq(schema.vendorOrders.vendorId, schema.vendors.id))
        .where(
          and(
            eq(schema.vendorOrders.id, input.vendor_order_id),
            eq(schema.vendorOrders.vendorId, vendorId!),
          ),
        )
        .limit(1);

      if (!vo) throw new Error('VENDOR_ORDER_NOT_FOUND');

      if (vo.paymentStatus !== 'PAID' && vo.paymentStatus !== 'PARTIALLY_REFUNDED') {
        throw new Error(
          `UNPAID_VENDOR_ORDER: Cannot pack or dispatch an order in ${vo.paymentStatus} payment state.`,
        );
      }

      const allowedFrom = new Set(['UNFULFILLED', 'BATCHED_FOR_EXPORT', 'PACKING']);
      if (!allowedFrom.has(vo.fulfillmentStatus)) {
        throw new Error(
          `INVALID_FULFILLMENT_TRANSITION: Order is already ${vo.fulfillmentStatus} and cannot move to ${input.next_status}.`,
        );
      }

      const unharvestedMadeToOrder = await tx
        .select({ id: schema.orderItems.id })
        .from(schema.orderItems)
        .where(
          and(
            eq(schema.orderItems.vendorOrderId, input.vendor_order_id),
            eq(schema.orderItems.isMadeToOrder, true),
            isNull(schema.orderItems.batchId),
          ),
        )
        .limit(1);
      if (unharvestedMadeToOrder.length > 0) {
        throw new Error(
          'MTO_BATCH_REQUIRED: Record the actual harvest batch before packing or dispatch.',
        );
      }

      await tx
        .update(schema.vendorOrders)
        .set({ fulfillmentStatus: input.next_status })
        .where(
          and(
            eq(schema.vendorOrders.id, input.vendor_order_id),
            eq(schema.vendorOrders.vendorId, vendorId!),
          ),
        );

      let outboxEventId: string | null = null;
      if (input.next_status === 'READY_TO_SHIP') {
        const [ev] = await tx
          .insert(schema.domainOutboxEvents)
          .values({
            eventName: 'vendor_order/ready_to_ship',
            aggregateType: 'ORDER',
            aggregateId: vo.orderId,
            payloadJson: {
              order_id: vo.orderId,
              vendor_order_id: vo.id,
              sub_order_number: vo.subOrderNumber,
              vendor_name: vo.vendorName,
            },
          })
          .returning({ id: schema.domainOutboxEvents.id });
        outboxEventId = ev?.id ?? null;
      }

      return {
        data: { id: input.vendor_order_id, status: input.next_status, outbox_event_id: outboxEventId },
        audit: {
          action: 'VENDOR_ORDER_STATUS_UPDATED',
          entityType: 'VENDOR_ORDER',
          entityId: input.vendor_order_id,
          before: { fulfillment_status: vo.fulfillmentStatus },
          after: { fulfillment_status: input.next_status, vendor_id: vendorId },
        },
      };
    },
  });

  if (result.ok) {
    if (result.data.outbox_event_id) {
      scheduleOutboxFlush([result.data.outbox_event_id]);
    }
    revalidatePath('/vendor');
    revalidatePath('/vendor/orders');
    revalidatePath(`/vendor/orders/${vendorOrderId}`);
  }
}

const logMadeToOrderHarvestSchema = z.object({
  vendor_order_id: z.string().uuid(),
  order_item_id: z.string().uuid(),
  batch_code: z
    .string()
    .trim()
    .min(3)
    .max(60)
    .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, numbers, dots, underscores or hyphens'),
  harvest_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  customer_delay_approved: z.boolean().default(false),
});

export async function logMadeToOrderHarvestBatchAction(formData: FormData) {
  const vendorOrderId = String(formData.get('vendor_order_id') ?? '');
  const result = await executeGuardedMutation({
    permission: 'orders:fulfill',
    requireVendor: true,
    schema: logMadeToOrderHarvestSchema,
    rawInput: {
      vendor_order_id: vendorOrderId,
      order_item_id: formData.get('order_item_id'),
      batch_code: formData.get('batch_code'),
      harvest_date: formData.get('harvest_date'),
      expiry_date: formData.get('expiry_date'),
      customer_delay_approved: formData.get('customer_delay_approved') === 'on',
    },
    handler: async ({ tx, input, vendorId, session }) => {
      const [row] = await tx
        .select({
          item: schema.orderItems,
          vendorOrder: schema.vendorOrders,
          order: schema.orders,
        })
        .from(schema.orderItems)
        .innerJoin(
          schema.vendorOrders,
          eq(schema.orderItems.vendorOrderId, schema.vendorOrders.id),
        )
        .innerJoin(schema.orders, eq(schema.vendorOrders.orderId, schema.orders.id))
        .where(
          and(
            eq(schema.orderItems.id, input.order_item_id),
            eq(schema.vendorOrders.id, input.vendor_order_id),
            eq(schema.vendorOrders.vendorId, vendorId!),
          ),
        )
        .limit(1);
      if (!row) throw new Error('VENDOR_ORDER_NOT_FOUND');
      await tx.execute(sql`SELECT id FROM public.orders WHERE id = ${row.order.id} FOR UPDATE`);
      const [currentItem] = await tx
        .select({
          batchId: schema.orderItems.batchId,
          paymentStatus: schema.orders.paymentStatus,
        })
        .from(schema.orderItems)
        .innerJoin(schema.orders, eq(schema.orderItems.orderId, schema.orders.id))
        .where(
          and(
            eq(schema.orderItems.id, input.order_item_id),
            eq(schema.orderItems.orderId, row.order.id),
          ),
        )
        .limit(1);
      if (!currentItem || currentItem.paymentStatus !== 'PAID' || currentItem.batchId) {
        throw new Error('MTO_ITEM_NOT_AWAITING_HARVEST');
      }
      if (row.order.paymentStatus !== 'PAID') throw new Error('MTO_ORDER_NOT_PAID');
      if (!row.item.isMadeToOrder || !row.item.madeToOrderWindowId || row.item.batchId) {
        throw new Error('MTO_ITEM_NOT_AWAITING_HARVEST');
      }
      if (!row.item.shelfLifeDaysSnapshot || !row.item.madeToOrderDispatchBySnapshot) {
        throw new Error('MTO_SNAPSHOT_MISSING');
      }
      if (
        input.expiry_date <= input.harvest_date ||
        input.expiry_date > addDaysIso(input.harvest_date, row.item.shelfLifeDaysSnapshot)
      ) {
        throw new Error('MTO_INVALID_EXPIRY_DATE');
      }
      if (
        getTodayIstIso() > row.item.madeToOrderDispatchBySnapshot &&
        !input.customer_delay_approved
      ) {
        throw new Error('MTO_DELAY_APPROVAL_REQUIRED');
      }

      const batchCode = input.batch_code.toUpperCase();
      const [existingBatch] = await tx
        .select({ id: schema.productBatches.id })
        .from(schema.productBatches)
        .where(eq(schema.productBatches.batchCode, batchCode))
        .limit(1);
      if (existingBatch) throw new Error('DUPLICATE_BATCH_CODE');

      const [batch] = await tx
        .insert(schema.productBatches)
        .values({
          variantId: row.item.variantId,
          batchCode,
          harvestDate: input.harvest_date,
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
        note: `Harvest recorded for paid order ${row.order.orderNumber}`,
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
      if (assigned.length === 0) throw new Error('MTO_ITEM_ALREADY_ASSIGNED');

      const [remaining] = await tx
        .select({ id: schema.orderItems.id })
        .from(schema.orderItems)
        .where(
          and(
            eq(schema.orderItems.vendorOrderId, row.vendorOrder.id),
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

      return {
        data: { order_item_id: row.item.id, batch_id: batch.id, batch_code: batch.batchCode },
        audit: {
          action: 'MTO_HARVEST_BATCH_RECORDED',
          entityType: 'ORDER_ITEM',
          entityId: row.item.id,
          before: { batch_id: null, batch_code: null },
          after: {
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

  if (result.ok) {
    revalidatePath('/vendor/orders');
    revalidatePath(`/vendor/orders/${vendorOrderId}`);
  }
}

const vendorProfileSchema = z.object({
  contact_name: z.string().trim().min(2).max(150),
  contact_phone: z.string().trim().min(10).max(20),
  origin_story_md: z.string().trim().max(3000).optional(),
});

export async function vendorUpdateProfileAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'orders:read',
    requireVendor: true,
    schema: vendorProfileSchema,
    rawInput: {
      contact_name: formData.get('contact_name'),
      contact_phone: formData.get('contact_phone'),
      origin_story_md: String(formData.get('origin_story_md') ?? '').trim() || undefined,
    },
    handler: async ({ tx, input, vendorId }) => {
      await tx
        .update(schema.vendors)
        .set({
          contactName: input.contact_name,
          contactPhone: input.contact_phone,
          originStoryMd: input.origin_story_md ?? null,
        })
        .where(eq(schema.vendors.id, vendorId!));

      return {
        data: { vendorId },
        audit: {
          action: 'VENDOR_PROFILE_UPDATED',
          entityType: 'VENDOR',
          entityId: vendorId!,
          after: { contact_name: input.contact_name },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/vendor/profile');
    revalidatePath('/vendor');
  }
}

const vendorReviewReplyFormSchema = z.object({
  review_id: z.string().uuid(),
  vendor_reply: z.string().trim().min(5, 'Reply must be at least 5 characters').max(1000),
});

/**
 * Strictly vendor-scoped producer reply on a PUBLISHED review of the vendor's own product.
 * Vendors can never moderate, hide, or publish reviews.
 */
export async function replyToVendorReviewAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'products:write',
    requireVendor: true,
    schema: vendorReviewReplyFormSchema,
    rawInput: {
      review_id: formData.get('review_id'),
      vendor_reply: formData.get('vendor_reply'),
    },
    handler: async ({ tx, input, vendorId, session }) => {
      const [row] = await tx
        .select({
          reviewId: schema.productReviews.id,
          previousReply: schema.productReviews.vendorReply,
          productSlug: schema.products.slug,
        })
        .from(schema.productReviews)
        .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
        .where(
          and(
            eq(schema.productReviews.id, input.review_id),
            eq(schema.products.vendorId, vendorId!),
            eq(schema.productReviews.status, 'PUBLISHED'),
          ),
        )
        .limit(1);

      if (!row) {
        throw new Error('PUBLISHED_REVIEW_NOT_FOUND');
      }

      const now = new Date();
      await tx
        .update(schema.productReviews)
        .set({
          vendorReply: input.vendor_reply,
          vendorRepliedAt: now,
          vendorRepliedBy: session.user.id,
          updatedAt: now,
        })
        .where(eq(schema.productReviews.id, row.reviewId));

      return {
        data: { id: row.reviewId, productSlug: row.productSlug },
        audit: {
          action: 'VENDOR_REVIEW_REPLIED',
          entityType: 'REVIEW',
          entityId: row.reviewId,
          before: { vendor_reply: row.previousReply },
          after: { vendor_reply: input.vendor_reply, vendor_id: vendorId },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/vendor/reviews');
    revalidatePath(`/products/${result.data.productSlug}`);
    revalidatePath('/admin/reviews');
  }
}

