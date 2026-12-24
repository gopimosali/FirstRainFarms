'use server';

import { eq, inArray } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { validateCategoryParentAssignment } from '@/lib/catalog/categories';
import { schema } from '@/lib/db';
import { MEDIA_META_SETTINGS_KEY } from '@/lib/media/library';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';

const bulkStatusSchema = z.object({
  product_ids: z.array(z.string().uuid()).min(1, 'Select at least one product'),
  next_status: z.enum(['APPROVED', 'REJECTED', 'ARCHIVED', 'DRAFT', 'PENDING_REVIEW']),
});

export async function bulkUpdateProductsStatusAction(formData: FormData) {
  const ids = formData.getAll('product_ids').map(String).filter(Boolean);
  const result = await executeGuardedMutation({
    permission: 'products:approve',
    schema: bulkStatusSchema,
    rawInput: {
      product_ids: ids,
      next_status: formData.get('next_status'),
    },
    handler: async ({ tx, input }) => {
      await tx
        .update(schema.products)
        .set({ approvalStatus: input.next_status })
        .where(inArray(schema.products.id, input.product_ids));

      return {
        data: { count: input.product_ids.length, status: input.next_status },
        audit: input.product_ids.map((id) => ({
          action: 'PRODUCT_BULK_STATUS_UPDATED',
          entityType: 'PRODUCT',
          entityId: id,
          after: { approval_status: input.next_status },
        })),
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/products');
    revalidatePath('/staff/approvals');
  }
}

function parseImageList(raw: FormDataEntryValue | null): string[] {
  const text = String(raw ?? '').trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return parsed.map(String).map((s) => s.trim()).filter(Boolean);
    }
  } catch {
    return text
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

const createFullProductSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    subtitle: z.string().trim().max(255).optional(),
    vendor_id: z.string().uuid(),
    category_id: z.string().uuid(),
    shipping_profile_id: z.string().uuid(),
    village_origin: z.string().trim().min(2).max(150),
    state_origin: z.string().trim().min(2).max(100),
    ingredients: z.string().trim().min(3).max(1000),
    description_md: z.string().trim().min(10).max(6000),
    storage_instructions: z.string().trim().max(255).optional(),
    shelf_life_days: z.coerce.number().int().min(7).max(1095).default(180),
    min_shippable_days: z.coerce.number().int().min(1).max(365).default(15),
    min_shippable_days_intl: z.coerce.number().int().min(15).max(365).default(75),
    is_export_eligible: z.boolean().default(false),
    export_hs_code: z.string().trim().max(20).optional(),
    approval_status: z.enum(['DRAFT', 'PENDING_REVIEW', 'APPROVED']).default('DRAFT'),
    image_urls: z.array(z.string().trim().min(1)).default([]),
    variant_label: z.string().trim().min(2).max(100),
    sku: z.string().trim().min(3).max(80),
    packaging_type: z.enum(['GLASS_JAR', 'PET_EXPORT', 'TIN', 'POUCH', 'BOX']).default('GLASS_JAR'),
    is_trial_size: z.boolean().default(false),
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
  })
  .refine((v) => v.sale_price_rupees <= v.mrp_rupees, {
    message: 'Sale price cannot exceed MRP',
  });

export async function createProductPageAction(formData: FormData) {
  const publishIntent = String(formData.get('intent') ?? 'draft');
  const nextStatus = publishIntent === 'publish' ? 'APPROVED' : 'DRAFT';

  const result = await executeGuardedMutation({
    permission: 'products:write',
    schema: createFullProductSchema,
    rawInput: {
      title: formData.get('title'),
      subtitle: String(formData.get('subtitle') ?? '').trim() || undefined,
      vendor_id: formData.get('vendor_id'),
      category_id: formData.get('category_id'),
      shipping_profile_id: formData.get('shipping_profile_id'),
      village_origin: formData.get('village_origin'),
      state_origin: formData.get('state_origin'),
      ingredients: formData.get('ingredients'),
      description_md: formData.get('description_md'),
      storage_instructions: String(formData.get('storage_instructions') ?? '').trim() || undefined,
      shelf_life_days: formData.get('shelf_life_days') || 180,
      min_shippable_days: formData.get('min_shippable_days') || 15,
      min_shippable_days_intl: formData.get('min_shippable_days_intl') || 75,
      is_export_eligible: formData.get('is_export_eligible') === 'on',
      export_hs_code: String(formData.get('export_hs_code') ?? '').trim() || undefined,
      approval_status: nextStatus,
      image_urls: parseImageList(formData.get('image_urls_json')),
      variant_label: formData.get('variant_label'),
      sku: formData.get('sku'),
      packaging_type: formData.get('packaging_type') || 'GLASS_JAR',
      is_trial_size: formData.get('is_trial_size') === 'on',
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
    },
    handler: async ({ tx, input, session }) => {
      const slugBase = input.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 120);
      const slug = `${slugBase}-${Date.now().toString(36).slice(-4)}`;

      const [product] = await tx
        .insert(schema.products)
        .values({
          vendorId: input.vendor_id,
          categoryId: input.category_id,
          slug,
          title: input.title,
          subtitle: input.subtitle ?? null,
          descriptionMd: input.description_md,
          ingredients: input.ingredients,
          storageInstructions: input.storage_instructions ?? null,
          shelfLifeDays: input.shelf_life_days,
          minShippableDays: input.min_shippable_days,
          minShippableDaysIntl: input.min_shippable_days_intl,
          isExportEligible: input.is_export_eligible,
          exportHsCode: input.export_hs_code ?? null,
          villageOrigin: input.village_origin,
          stateOrigin: input.state_origin,
          imageUrlsJson: input.image_urls,
          approvalStatus: input.approval_status,
        })
        .returning();

      const [variant] = await tx
        .insert(schema.productVariants)
        .values({
          productId: product!.id,
          sku: input.sku.toUpperCase(),
          label: input.variant_label,
          packagingType: input.packaging_type,
          isTrialSize: input.is_trial_size,
          imageUrl: input.image_urls[0] ?? null,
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
          referenceType: 'ADMIN_PRODUCT_CREATE',
          actorUserId: session.user.id,
          note: `Opening stock for ${input.sku.toUpperCase()}`,
        });
      }

      return {
        data: { productId: product!.id },
        audit: {
          action: 'PRODUCT_CREATED',
          entityType: 'PRODUCT',
          entityId: product!.id,
          after: {
            title: input.title,
            slug,
            approval_status: input.approval_status,
            sku: input.sku.toUpperCase(),
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/products');
    redirect(`/admin/products/${result.data.productId}`);
  }
}

const updateProductSchema = z.object({
  product_id: z.string().uuid(),
  title: z.string().trim().min(3).max(200),
  subtitle: z.string().trim().max(255).optional(),
  vendor_id: z.string().uuid(),
  category_id: z.string().uuid(),
  village_origin: z.string().trim().min(2).max(150),
  state_origin: z.string().trim().min(2).max(100),
  ingredients: z.string().trim().min(3).max(1000),
  description_md: z.string().trim().min(10).max(6000),
  storage_instructions: z.string().trim().max(255).optional(),
  shelf_life_days: z.coerce.number().int().min(7).max(1095),
  min_shippable_days: z.coerce.number().int().min(1).max(365),
  min_shippable_days_intl: z.coerce.number().int().min(15).max(365),
  is_export_eligible: z.boolean(),
  export_hs_code: z.string().trim().max(20).optional(),
  approval_status: z.enum(['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED']),
  image_urls: z.array(z.string().trim().min(1)).default([]),
});

export async function updateProductPageAction(formData: FormData) {
  const productId = String(formData.get('product_id') ?? '');
  const result = await executeGuardedMutation({
    permission: 'products:write',
    schema: updateProductSchema,
    rawInput: {
      product_id: productId,
      title: formData.get('title'),
      subtitle: String(formData.get('subtitle') ?? '').trim() || undefined,
      vendor_id: formData.get('vendor_id'),
      category_id: formData.get('category_id'),
      village_origin: formData.get('village_origin'),
      state_origin: formData.get('state_origin'),
      ingredients: formData.get('ingredients'),
      description_md: formData.get('description_md'),
      storage_instructions: String(formData.get('storage_instructions') ?? '').trim() || undefined,
      shelf_life_days: formData.get('shelf_life_days'),
      min_shippable_days: formData.get('min_shippable_days'),
      min_shippable_days_intl: formData.get('min_shippable_days_intl'),
      is_export_eligible: formData.get('is_export_eligible') === 'on',
      export_hs_code: String(formData.get('export_hs_code') ?? '').trim() || undefined,
      approval_status: formData.get('approval_status'),
      image_urls: parseImageList(formData.get('image_urls_json')),
    },
    handler: async ({ tx, input }) => {
      const [before] = await tx
        .select({ title: schema.products.title, status: schema.products.approvalStatus })
        .from(schema.products)
        .where(eq(schema.products.id, input.product_id))
        .limit(1);
      if (!before) throw new Error('PRODUCT_NOT_FOUND');

      await tx
        .update(schema.products)
        .set({
          title: input.title,
          subtitle: input.subtitle ?? null,
          vendorId: input.vendor_id,
          categoryId: input.category_id,
          villageOrigin: input.village_origin,
          stateOrigin: input.state_origin,
          ingredients: input.ingredients,
          descriptionMd: input.description_md,
          storageInstructions: input.storage_instructions ?? null,
          shelfLifeDays: input.shelf_life_days,
          minShippableDays: input.min_shippable_days,
          minShippableDaysIntl: input.min_shippable_days_intl,
          isExportEligible: input.is_export_eligible,
          exportHsCode: input.export_hs_code ?? null,
          approvalStatus: input.approval_status,
          imageUrlsJson: input.image_urls,
        })
        .where(eq(schema.products.id, input.product_id));

      return {
        data: { productId: input.product_id },
        audit: {
          action: 'PRODUCT_UPDATED',
          entityType: 'PRODUCT',
          entityId: input.product_id,
          before,
          after: {
            title: input.title,
            approval_status: input.approval_status,
            images_count: input.image_urls.length,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/products');
    revalidatePath(`/admin/products/${productId}`);
    redirect(`/admin/products/${productId}`);
  }
}

const createVariantSchema = z
  .object({
    product_id: z.string().uuid(),
    label: z.string().trim().min(2).max(100),
    sku: z.string().trim().min(3).max(80),
    packaging_type: z.enum(['GLASS_JAR', 'PET_EXPORT', 'TIN', 'POUCH', 'BOX']).default('GLASS_JAR'),
    image_url: z.string().trim().optional(),
    is_trial_size: z.boolean().default(false),
    mrp_rupees: z.coerce.number().positive(),
    sale_price_rupees: z.coerce.number().positive(),
    hsn_code: z.string().trim().min(4).max(20),
    gst_rate_bps: z.coerce.number().int().refine((v) => [0, 500, 1200, 1800, 2800].includes(v)),
    net_weight_grams: z.coerce.number().int().min(10).max(50000),
    gross_weight_grams: z.coerce.number().int().min(10).max(50000),
    length_cm: z.coerce.number().int().min(2).max(100).default(12),
    width_cm: z.coerce.number().int().min(2).max(100).default(12),
    height_cm: z.coerce.number().int().min(2).max(100).default(16),
    shipping_profile_id: z.string().uuid(),
    batch_code: z.string().trim().min(3).max(60),
    harvest_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    initial_stock: z.coerce.number().int().min(0).max(100000),
  })
  .refine((v) => v.sale_price_rupees <= v.mrp_rupees, {
    message: 'Sale price cannot exceed MRP',
  });

export async function createVariantForProductAction(formData: FormData) {
  const productId = String(formData.get('product_id') ?? '');
  const result = await executeGuardedMutation({
    permission: 'products:write',
    schema: createVariantSchema,
    rawInput: {
      product_id: productId,
      label: formData.get('label'),
      sku: formData.get('sku'),
      packaging_type: formData.get('packaging_type') || 'GLASS_JAR',
      image_url: String(formData.get('image_url') ?? '').trim() || undefined,
      is_trial_size: formData.get('is_trial_size') === 'on',
      mrp_rupees: formData.get('mrp_rupees'),
      sale_price_rupees: formData.get('sale_price_rupees'),
      hsn_code: formData.get('hsn_code'),
      gst_rate_bps: formData.get('gst_rate_bps'),
      net_weight_grams: formData.get('net_weight_grams'),
      gross_weight_grams: formData.get('gross_weight_grams'),
      length_cm: formData.get('length_cm') || 12,
      width_cm: formData.get('width_cm') || 12,
      height_cm: formData.get('height_cm') || 16,
      shipping_profile_id: formData.get('shipping_profile_id'),
      batch_code: formData.get('batch_code'),
      harvest_date: formData.get('harvest_date'),
      expiry_date: formData.get('expiry_date'),
      initial_stock: formData.get('initial_stock'),
    },
    handler: async ({ tx, input, session }) => {
      const [variant] = await tx
        .insert(schema.productVariants)
        .values({
          productId: input.product_id,
          sku: input.sku.toUpperCase(),
          label: input.label,
          packagingType: input.packaging_type,
          imageUrl: input.image_url ?? null,
          isTrialSize: input.is_trial_size,
          mrpPaise: Math.round(input.mrp_rupees * 100),
          salePricePaise: Math.round(input.sale_price_rupees * 100),
          hsnCode: input.hsn_code,
          gstRateBps: input.gst_rate_bps,
          netWeightGrams: input.net_weight_grams,
          grossWeightGrams: input.gross_weight_grams,
          lengthCm: input.length_cm,
          widthCm: input.width_cm,
          heightCm: input.height_cm,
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
          referenceType: 'ADMIN_VARIANT_CREATE',
          actorUserId: session.user.id,
          note: `Opening stock for ${input.sku.toUpperCase()}`,
        });
      }

      return {
        data: { variantId: variant!.id },
        audit: {
          action: 'PRODUCT_VARIANT_CREATED',
          entityType: 'PRODUCT_VARIANT',
          entityId: variant!.id,
          after: { product_id: input.product_id, sku: input.sku.toUpperCase(), label: input.label },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath(`/admin/products/${productId}`);
    redirect(`/admin/products/${productId}`);
  }
}

const categorySchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase letters, numbers, and hyphens'),
  parent_id: z.string().uuid().optional().nullable(),
  sort_order: z.coerce.number().int().min(0).max(9999).default(0),
  is_active: z.boolean().default(true),
});

export async function createCategoryAction(formData: FormData) {
  const parentRaw = String(formData.get('parent_id') ?? '').trim();
  const result = await executeGuardedMutation({
    permission: 'categories:manage',
    schema: categorySchema,
    rawInput: {
      name: formData.get('name'),
      slug: String(formData.get('slug') ?? '').trim().toLowerCase(),
      parent_id: parentRaw || null,
      sort_order: formData.get('sort_order') || 0,
      is_active: formData.get('is_active') === 'on',
    },
    handler: async ({ tx, input }) => {
      const existingAll = await tx
        .select({
          id: schema.categories.id,
          slug: schema.categories.slug,
          parentId: schema.categories.parentId,
        })
        .from(schema.categories);

      const check = validateCategoryParentAssignment({
        parentId: input.parent_id ?? null,
        slug: input.slug,
        allCategories: existingAll,
      });
      if (!check.ok) {
        throw new Error(`${check.code}: ${check.message}`);
      }

      const [created] = await tx
        .insert(schema.categories)
        .values({
          name: input.name,
          slug: input.slug,
          parentId: input.parent_id ?? null,
          sortOrder: input.sort_order,
          isActive: input.is_active,
        })
        .returning();

      return {
        data: { id: created!.id },
        audit: {
          action: 'CATEGORY_CREATED',
          entityType: 'CATEGORY',
          entityId: created!.id,
          after: { name: input.name, slug: input.slug, parent_id: input.parent_id ?? null },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/categories');
    redirect('/admin/categories');
  }
  redirect(`/admin/categories/create?error=${encodeURIComponent(result.error)}`);
}

export async function updateCategoryAction(formData: FormData) {
  const idRaw = String(formData.get('id') ?? '').trim();
  const parentRaw = String(formData.get('parent_id') ?? '').trim();
  const result = await executeGuardedMutation({
    permission: 'categories:manage',
    schema: categorySchema.extend({ id: z.string().uuid() }),
    rawInput: {
      id: idRaw,
      name: formData.get('name'),
      slug: String(formData.get('slug') ?? '').trim().toLowerCase(),
      parent_id: parentRaw || null,
      sort_order: formData.get('sort_order') || 0,
      is_active: formData.get('is_active') === 'on',
    },
    handler: async ({ tx, input }) => {
      const existingAll = await tx
        .select({
          id: schema.categories.id,
          slug: schema.categories.slug,
          parentId: schema.categories.parentId,
        })
        .from(schema.categories);

      const check = validateCategoryParentAssignment({
        categoryId: input.id,
        parentId: input.parent_id ?? null,
        slug: input.slug,
        allCategories: existingAll,
      });
      if (!check.ok) {
        throw new Error(`${check.code}: ${check.message}`);
      }

      await tx
        .update(schema.categories)
        .set({
          name: input.name,
          slug: input.slug,
          parentId: input.parent_id ?? null,
          sortOrder: input.sort_order,
          isActive: input.is_active,
        })
        .where(eq(schema.categories.id, input.id));

      return {
        data: { id: input.id },
        audit: {
          action: 'CATEGORY_UPDATED',
          entityType: 'CATEGORY',
          entityId: input.id,
          after: {
            name: input.name,
            slug: input.slug,
            parent_id: input.parent_id ?? null,
            is_active: input.is_active,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/categories');
    redirect('/admin/categories');
  }
  redirect(`/admin/categories/${encodeURIComponent(idRaw)}/edit?error=${encodeURIComponent(result.error)}`);
}

const updateMediaAltSchema = z.object({
  url: z.string().trim().min(1).max(400),
  alt_text: z.string().trim().max(250),
});

export async function saveMediaAltTextAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'media:manage',
    schema: updateMediaAltSchema,
    rawInput: {
      url: formData.get('url'),
      alt_text: formData.get('alt_text') ?? '',
    },
    handler: async ({ tx, input, session }) => {
      const [existing] = await tx
        .select({ valueJson: schema.storefrontSettings.valueJson })
        .from(schema.storefrontSettings)
        .where(eq(schema.storefrontSettings.key, MEDIA_META_SETTINGS_KEY))
        .limit(1);

      const nextMap = {
        ...((existing?.valueJson ?? {}) as Record<string, unknown>),
        [input.url]: { alt_text: input.alt_text },
      };

      await tx
        .insert(schema.storefrontSettings)
        .values({
          key: MEDIA_META_SETTINGS_KEY,
          valueJson: nextMap,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.storefrontSettings.key,
          set: {
            valueJson: nextMap,
            updatedBy: session.user.id,
            updatedAt: new Date(),
          },
        });

      return {
        data: { url: input.url },
        audit: {
          action: 'MEDIA_METADATA_UPDATED',
          entityType: 'MEDIA',
          entityId: session.user.id,
          after: { url: input.url, alt_text: input.alt_text },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/admin/media');
  }
}
