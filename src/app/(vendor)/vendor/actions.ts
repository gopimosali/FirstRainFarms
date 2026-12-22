'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { schema } from '@/lib/db';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';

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
