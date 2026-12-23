'use server';

import { and, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { schema } from '@/lib/db';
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
      const updated = await tx
        .update(schema.vendorOrders)
        .set({ fulfillmentStatus: input.next_status })
        .where(
          and(
            eq(schema.vendorOrders.id, input.vendor_order_id),
            eq(schema.vendorOrders.vendorId, vendorId!),
          ),
        )
        .returning({ id: schema.vendorOrders.id });

      if (updated.length === 0) throw new Error('VENDOR_ORDER_NOT_FOUND');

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
        throw new Error('MTO_BATCH_REQUIRED: Record the actual harvest batch before packing or dispatch.');
      }

      return {
        data: { id: input.vendor_order_id, status: input.next_status },
        audit: {
          action: 'VENDOR_ORDER_STATUS_UPDATED',
          entityType: 'VENDOR_ORDER',
          entityId: input.vendor_order_id,
          after: { fulfillment_status: input.next_status, vendor_id: vendorId },
        },
      };
    },
  });

  if (result.ok) {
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

const vendorProductCreateSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    subtitle: z.string().trim().max(255).optional(),
    category_id: z.string().uuid(),
    shipping_profile_id: z.string().uuid(),
    ingredients: z.string().trim().min(3).max(1000),
    description_md: z.string().trim().min(10).max(4000),
    shelf_life_days: z.coerce.number().int().min(7).max(1095).default(180),
    variant_label: z.string().trim().min(2).max(100),
    sku: z.string().trim().min(3).max(80),
    mrp_rupees: z.coerce.number().positive(),
    sale_price_rupees: z.coerce.number().positive(),
    hsn_code: z.string().trim().min(4).max(20),
    gst_rate_bps: z.coerce.number().int().refine((v) => [0, 500, 1200, 1800, 2800].includes(v)),
    net_weight_grams: z.coerce.number().int().min(10).max(50000),
    gross_weight_grams: z.coerce.number().int().min(10).max(50000),
    batch_code: z.string().trim().min(3).max(60),
    harvest_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    initial_stock: z.coerce.number().int().min(0).max(100000),
    image_urls_json: z.string().optional(),
  })
  .refine((v) => v.sale_price_rupees <= v.mrp_rupees, {
    message: 'Sale price cannot exceed MRP',
  });

/**
 * Vendor product submission — ALWAYS sets vendorId = session.vendorId and approvalStatus = PENDING_REVIEW.
 */
export async function vendorCreateProductAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'products:write',
    requireVendor: true,
    schema: vendorProductCreateSchema,
    rawInput: {
      title: formData.get('title'),
      subtitle: String(formData.get('subtitle') ?? '').trim() || undefined,
      category_id: formData.get('category_id'),
      shipping_profile_id: formData.get('shipping_profile_id'),
      ingredients: formData.get('ingredients'),
      description_md: formData.get('description_md'),
      shelf_life_days: formData.get('shelf_life_days') || 180,
      variant_label: formData.get('variant_label'),
      sku: formData.get('sku'),
      mrp_rupees: formData.get('mrp_rupees'),
      sale_price_rupees: formData.get('sale_price_rupees'),
      hsn_code: formData.get('hsn_code'),
      gst_rate_bps: formData.get('gst_rate_bps'),
      net_weight_grams: formData.get('net_weight_grams'),
      gross_weight_grams: formData.get('gross_weight_grams'),
      batch_code: formData.get('batch_code'),
      harvest_date: formData.get('harvest_date'),
      expiry_date: formData.get('expiry_date'),
      initial_stock: formData.get('initial_stock'),
      image_urls_json: String(formData.get('image_urls_json') ?? '[]'),
    },
    handler: async ({ tx, input, vendorId, session }) => {
      const [vendor] = await tx
        .select({ village: schema.vendors.village, state: schema.vendors.state })
        .from(schema.vendors)
        .where(eq(schema.vendors.id, vendorId!))
        .limit(1);
      if (!vendor) throw new Error('VENDOR_NOT_FOUND');

      let images: string[] = [];
      try {
        const parsed = JSON.parse(input.image_urls_json ?? '[]');
        if (Array.isArray(parsed)) images = parsed.map(String).filter(Boolean);
      } catch {
        images = [];
      }

      const slugBase = input.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 120);
      const slug = `${slugBase}-${Date.now().toString(36).slice(-4)}`;

      const [product] = await tx
        .insert(schema.products)
        .values({
          vendorId: vendorId!,
          categoryId: input.category_id,
          slug,
          title: input.title,
          subtitle: input.subtitle ?? null,
          descriptionMd: input.description_md,
          ingredients: input.ingredients,
          shelfLifeDays: input.shelf_life_days,
          villageOrigin: vendor.village,
          stateOrigin: vendor.state,
          imageUrlsJson: images,
          approvalStatus: 'PENDING_REVIEW', // Vendors cannot self-approve
        })
        .returning();

      const [variant] = await tx
        .insert(schema.productVariants)
        .values({
          productId: product!.id,
          sku: input.sku.toUpperCase(),
          label: input.variant_label,
          packagingType: 'GLASS_JAR',
          imageUrl: images[0] ?? null,
          mrpPaise: Math.round(input.mrp_rupees * 100),
          salePricePaise: Math.round(input.sale_price_rupees * 100),
          hsnCode: input.hsn_code,
          gstRateBps: input.gst_rate_bps,
          netWeightGrams: input.net_weight_grams,
          grossWeightGrams: input.gross_weight_grams,
          lengthCm: 12,
          widthCm: 12,
          heightCm: 16,
          shippingProfileId: input.shipping_profile_id,
          isActive: true,
        })
        .returning();

      const [batch] = await tx
        .insert(schema.productBatches)
        .values({
          variantId: variant!.id,
          batchCode: input.batch_code.toUpperCase(),
          harvestDate: input.harvest_date,
          packedDate: input.harvest_date,
          expiryDate: input.expiry_date,
          onHand: input.initial_stock,
          reserved: 0,
          status: 'ACTIVE',
        })
        .returning();

      if (input.initial_stock > 0) {
        await tx.insert(schema.inventoryMovements).values({
          batchId: batch!.id,
          deltaOnHand: input.initial_stock,
          deltaReserved: 0,
          reasonCode: 'RESTOCK',
          referenceType: 'VENDOR_SUBMISSION',
          actorUserId: session.user.id,
          note: `Vendor opening batch ${input.batch_code.toUpperCase()}`,
        });
      }

      return {
        data: { id: product!.id },
        audit: {
          action: 'VENDOR_PRODUCT_SUBMITTED',
          entityType: 'PRODUCT',
          entityId: product!.id,
          after: { vendor_id: vendorId, title: input.title, status: 'PENDING_REVIEW' },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/vendor/products');
    redirect('/vendor/products');
  }
}

const vendorProductUpdateSchema = z.object({
  product_id: z.string().uuid(),
  title: z.string().trim().min(3).max(200),
  subtitle: z.string().trim().max(255).optional(),
  ingredients: z.string().trim().min(3).max(1000),
  description_md: z.string().trim().min(10).max(4000),
  storage_instructions: z.string().trim().max(255).optional(),
  image_urls_json: z.string().optional(),
});

export async function vendorUpdateProductAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'products:write',
    requireVendor: true,
    schema: vendorProductUpdateSchema,
    rawInput: {
      product_id: formData.get('product_id'),
      title: formData.get('title'),
      subtitle: String(formData.get('subtitle') ?? '').trim() || undefined,
      ingredients: formData.get('ingredients'),
      description_md: formData.get('description_md'),
      storage_instructions: String(formData.get('storage_instructions') ?? '').trim() || undefined,
      image_urls_json: String(formData.get('image_urls_json') ?? '[]'),
    },
    handler: async ({ tx, input, vendorId }) => {
      let images: string[] = [];
      try {
        const parsed = JSON.parse(input.image_urls_json ?? '[]');
        if (Array.isArray(parsed)) images = parsed.map(String).filter(Boolean);
      } catch {
        images = [];
      }

      const updated = await tx
        .update(schema.products)
        .set({
          title: input.title,
          subtitle: input.subtitle ?? null,
          ingredients: input.ingredients,
          descriptionMd: input.description_md,
          storageInstructions: input.storage_instructions ?? null,
          imageUrlsJson: images,
        })
        .where(
          and(eq(schema.products.id, input.product_id), eq(schema.products.vendorId, vendorId!)),
        )
        .returning({ id: schema.products.id });

      if (updated.length === 0) throw new Error('PRODUCT_NOT_FOUND');

      return {
        data: { id: input.product_id },
        audit: {
          action: 'VENDOR_PRODUCT_UPDATED',
          entityType: 'PRODUCT',
          entityId: input.product_id,
          after: { vendor_id: vendorId, title: input.title },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/vendor/products');
    redirect('/vendor/products');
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
