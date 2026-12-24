'use server';

import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { ALL_PERMISSIONS, ROLE_TEMPLATES, validatePermissions } from '@/lib/auth/permissions';
import { schema } from '@/lib/db';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';
import {
  ANNOUNCEMENT_BAR_SETTINGS_KEY,
  announcementBarSettingsSchema,
  PAYMENT_SUPPORT_SETTINGS_KEY,
  paymentSupportSettingsSchema,
  PLATFORM_COMPLIANCE_SETTINGS_KEY,
  platformComplianceSettingsSchema,
} from '@/lib/settings/storefront-settings';

const approveProductSchema = z.object({
  product_id: z.string().uuid(),
  next_status: z.enum(['DRAFT', 'APPROVED', 'REJECTED', 'ARCHIVED']),
});

export async function updateProductApprovalAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'products:approve',
    schema: approveProductSchema,
    rawInput: {
      product_id: formData.get('product_id'),
      next_status: formData.get('next_status'),
    },
    handler: async ({ tx, input }) => {
      const [before] = await tx
        .select({ status: schema.products.approvalStatus })
        .from(schema.products)
        .where(eq(schema.products.id, input.product_id))
        .limit(1);
      if (!before) throw new Error('PRODUCT_NOT_FOUND');

      await tx
        .update(schema.products)
        .set({ approvalStatus: input.next_status })
        .where(eq(schema.products.id, input.product_id));

      return {
        data: { productId: input.product_id, status: input.next_status },
        audit: {
          action: 'PRODUCT_APPROVAL_UPDATED',
          entityType: 'PRODUCT',
          entityId: input.product_id,
          before: { approval_status: before.status },
          after: { approval_status: input.next_status },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/catalog');
    revalidatePath('/admin/products');
    revalidatePath(`/admin/products/${result.data.productId}`);
    revalidatePath('/staff/approvals');
  }
}

const createInviteSchema = z.object({
  email: z.string().trim().email(),
  template_slug: z
    .string()
    .refine((val) => Object.prototype.hasOwnProperty.call(ROLE_TEMPLATES, val), 'Invalid role template'),
  vendor_id: z.string().uuid().optional().nullable(),
  permissions: z
    .array(z.string().refine((p) => ALL_PERMISSIONS.has(p), 'Invalid permission'))
    .min(1, 'Select at least 1 permission'),
});

export async function createStaffInvitationAction(formData: FormData) {
  const vendorRaw = String(formData.get('vendor_id') ?? '').trim();
  const submittedPerms = formData.getAll('permissions').map(String).filter(Boolean);
  const templateSlug = String(formData.get('template_slug') ?? '').trim();
  const fallbackPerms = ROLE_TEMPLATES[templateSlug]?.permissions ?? [];

  const result = await executeGuardedMutation({
    permission: 'users:manage',
    schema: createInviteSchema,
    rawInput: {
      email: formData.get('email'),
      template_slug: templateSlug,
      vendor_id: vendorRaw || null,
      permissions: submittedPerms.length > 0 ? submittedPerms : fallbackPerms,
    },
    handler: async ({ tx, input, session }) => {
      const isVendorScoped = input.template_slug === 'vendor' || Boolean(input.vendor_id);
      if (isVendorScoped && !input.vendor_id) {
        throw new Error('Please choose a Farm / Vendor account for Vendor invites.');
      }
      const validatedPerms = validatePermissions(input.permissions, {
        vendorScoped: isVendorScoped,
      });

      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const [invite] = await tx
        .insert(schema.invitations)
        .values({
          email: input.email.toLowerCase(),
          templateSlug: input.template_slug,
          permissionsJson: validatedPerms,
          vendorId: input.vendor_id ?? null,
          invitedBy: session.user.id,
          expiresAt,
        })
        .returning();

      return {
        data: { id: invite!.id, email: input.email.toLowerCase() },
        audit: {
          action: 'STAFF_INVITATION_CREATED',
          entityType: 'INVITATION',
          entityId: invite!.id,
          after: {
            email: input.email.toLowerCase(),
            template_slug: input.template_slug,
            permissions: validatedPerms,
            vendor_id: input.vendor_id ?? null,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/admin/staff');
    redirect(`/admin/staff?invited=${encodeURIComponent(result.data.email)}`);
  }
  redirect(`/admin/staff/invite?error=${encodeURIComponent(result.error)}`);
}

export async function savePaymentSupportSettingsAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'settings:manage',
    schema: paymentSupportSettingsSchema,
    rawInput: {
      upi_id: formData.get('upi_id'),
      upi_payee_name: formData.get('upi_payee_name'),
      bank_account_name: formData.get('bank_account_name'),
      bank_account_number: formData.get('bank_account_number') ?? '',
      bank_ifsc: formData.get('bank_ifsc') ?? '',
      bank_name: formData.get('bank_name') ?? '',
      whatsapp_number: formData.get('whatsapp_number'),
      support_email: formData.get('support_email'),
      payment_note: formData.get('payment_note') ?? '',
    },
    handler: async ({ tx, input, session }) => {
      const [existing] = await tx
        .select({ valueJson: schema.storefrontSettings.valueJson })
        .from(schema.storefrontSettings)
        .where(eq(schema.storefrontSettings.key, PAYMENT_SUPPORT_SETTINGS_KEY))
        .limit(1);

      await tx
        .insert(schema.storefrontSettings)
        .values({
          key: PAYMENT_SUPPORT_SETTINGS_KEY,
          valueJson: input as unknown as Record<string, unknown>,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.storefrontSettings.key,
          set: {
            valueJson: input as unknown as Record<string, unknown>,
            updatedBy: session.user.id,
            updatedAt: new Date(),
          },
        });

      return {
        data: { key: PAYMENT_SUPPORT_SETTINGS_KEY },
        audit: {
          action: 'STOREFRONT_PAYMENT_SETTINGS_UPDATED',
          entityType: 'STOREFRONT_SETTINGS',
          entityId: session.user.id,
          before: existing?.valueJson ?? null,
          after: input as unknown as Record<string, unknown>,
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('storefront-settings', 'max');
    revalidatePath('/admin/settings');
    revalidatePath('/contact');
    redirect('/admin/settings?saved=payment');
  }
  redirect(`/admin/settings?error=${encodeURIComponent(result.error)}`);
}

export async function saveAnnouncementBarSettingsAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'settings:manage',
    schema: announcementBarSettingsSchema,
    rawInput: {
      enabled: formData.get('enabled') === 'on',
      text: formData.get('text'),
      link_url: formData.get('link_url') ?? '',
    },
    handler: async ({ tx, input, session }) => {
      const [existing] = await tx
        .select({ valueJson: schema.storefrontSettings.valueJson })
        .from(schema.storefrontSettings)
        .where(eq(schema.storefrontSettings.key, ANNOUNCEMENT_BAR_SETTINGS_KEY))
        .limit(1);

      await tx
        .insert(schema.storefrontSettings)
        .values({
          key: ANNOUNCEMENT_BAR_SETTINGS_KEY,
          valueJson: input as unknown as Record<string, unknown>,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.storefrontSettings.key,
          set: {
            valueJson: input as unknown as Record<string, unknown>,
            updatedBy: session.user.id,
            updatedAt: new Date(),
          },
        });

      return {
        data: { key: ANNOUNCEMENT_BAR_SETTINGS_KEY },
        audit: {
          action: 'STOREFRONT_ANNOUNCEMENT_BAR_UPDATED',
          entityType: 'STOREFRONT_SETTINGS',
          entityId: session.user.id,
          before: existing?.valueJson ?? null,
          after: input as unknown as Record<string, unknown>,
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('storefront-settings', 'max');
    revalidatePath('/', 'layout');
    revalidatePath('/admin/settings');
    redirect('/admin/settings?saved=announcement');
  }
  redirect(`/admin/settings?error=${encodeURIComponent(result.error)}`);
}

export async function savePlatformComplianceSettingsAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'settings:manage',
    schema: platformComplianceSettingsSchema,
    rawInput: {
      legal_name: String(formData.get('legal_name') ?? 'First Rain Farms').trim() || 'First Rain Farms',
      fssai_license_no: String(formData.get('fssai_license_no') ?? '').trim(),
      fssai_expires_at: String(formData.get('fssai_expires_at') ?? '').trim(),
    },
    handler: async ({ tx, input, session }) => {
      const [existing] = await tx
        .select({ valueJson: schema.storefrontSettings.valueJson })
        .from(schema.storefrontSettings)
        .where(eq(schema.storefrontSettings.key, PLATFORM_COMPLIANCE_SETTINGS_KEY))
        .limit(1);

      await tx
        .insert(schema.storefrontSettings)
        .values({
          key: PLATFORM_COMPLIANCE_SETTINGS_KEY,
          valueJson: input as unknown as Record<string, unknown>,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.storefrontSettings.key,
          set: {
            valueJson: input as unknown as Record<string, unknown>,
            updatedBy: session.user.id,
            updatedAt: new Date(),
          },
        });

      return {
        data: { key: PLATFORM_COMPLIANCE_SETTINGS_KEY },
        audit: {
          action: 'PLATFORM_COMPLIANCE_SETTINGS_UPDATED',
          entityType: 'STOREFRONT_SETTINGS',
          entityId: session.user.id,
          before: existing?.valueJson ?? null,
          after: input as unknown as Record<string, unknown>,
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('storefront-settings', 'max');
    revalidateTag('catalog', 'max');
    revalidatePath('/', 'layout');
    revalidatePath('/admin/settings');
    redirect('/admin/settings?saved=compliance');
  }
  redirect(`/admin/settings?error=${encodeURIComponent(result.error)}`);
}

const updateVariantPricingSchema = z
  .object({
    variant_id: z.string().uuid(),
    mrp_rupees: z.coerce.number().positive(),
    sale_price_rupees: z.coerce.number().positive(),
    is_active: z.boolean(),
  })
  .refine((v) => v.sale_price_rupees <= v.mrp_rupees, {
    message: 'Sale price cannot exceed MRP',
  });

export async function updateVariantPricingAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'products:write',
    schema: updateVariantPricingSchema,
    rawInput: {
      variant_id: formData.get('variant_id'),
      mrp_rupees: formData.get('mrp_rupees'),
      sale_price_rupees: formData.get('sale_price_rupees'),
      is_active: formData.get('is_active') === 'on' || formData.get('is_active') === 'true',
    },
    handler: async ({ tx, input }) => {
      const mrpPaise = Math.round(input.mrp_rupees * 100);
      const salePricePaise = Math.round(input.sale_price_rupees * 100);

      const [before] = await tx
        .select({
          mrpPaise: schema.productVariants.mrpPaise,
          salePricePaise: schema.productVariants.salePricePaise,
          isActive: schema.productVariants.isActive,
        })
        .from(schema.productVariants)
        .where(eq(schema.productVariants.id, input.variant_id))
        .limit(1);
      if (!before) throw new Error('VARIANT_NOT_FOUND');

      await tx
        .update(schema.productVariants)
        .set({
          mrpPaise,
          salePricePaise,
          isActive: input.is_active,
        })
        .where(eq(schema.productVariants.id, input.variant_id));

      return {
        data: { variant_id: input.variant_id },
        audit: {
          action: 'VARIANT_PRICING_UPDATED',
          entityType: 'PRODUCT_VARIANT',
          entityId: input.variant_id,
          before,
          after: { mrpPaise, salePricePaise, isActive: input.is_active },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/catalog');
  }
}

const adjustBatchStockSchema = z.object({
  batch_id: z.string().uuid(),
  delta: z.coerce.number().int().refine((n) => n !== 0 && Math.abs(n) <= 100000, 'Enter non-zero integer delta'),
  note: z.string().trim().max(200).optional(),
});

export async function adjustBatchStockAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'inventory:adjust',
    schema: adjustBatchStockSchema,
    rawInput: {
      batch_id: formData.get('batch_id'),
      delta: formData.get('delta'),
      note: String(formData.get('note') ?? '').trim() || undefined,
    },
    handler: async ({ tx, input, session }) => {
      const updated = await tx
        .update(schema.productBatches)
        .set({
          onHand: sql`${schema.productBatches.onHand} + ${input.delta}`,
        })
        .where(
          and(
            eq(schema.productBatches.id, input.batch_id),
            sql`(${schema.productBatches.onHand} + ${input.delta}) >= ${schema.productBatches.reserved}`,
            sql`(${schema.productBatches.onHand} + ${input.delta}) >= 0`,
          ),
        )
        .returning({
          id: schema.productBatches.id,
          batchCode: schema.productBatches.batchCode,
          onHand: schema.productBatches.onHand,
          reserved: schema.productBatches.reserved,
        });

      if (updated.length === 0) {
        throw new Error('INVALID_STOCK_ADJUSTMENT: Stock cannot drop below reserved quantity');
      }

      await tx.insert(schema.inventoryMovements).values({
        batchId: input.batch_id,
        deltaOnHand: input.delta,
        deltaReserved: 0,
        reasonCode: input.delta > 0 ? 'RESTOCK' : 'MANUAL_ADJUST',
        referenceType: 'ADMIN_MANUAL',
        actorUserId: session.user.id,
        note: input.note ?? (input.delta > 0 ? 'Admin restock' : 'Admin stock adjustment'),
      });

      return {
        data: updated[0],
        audit: {
          action: 'BATCH_STOCK_ADJUSTED',
          entityType: 'PRODUCT_BATCH',
          entityId: input.batch_id,
          after: {
            batch_code: updated[0]!.batchCode,
            delta: input.delta,
            new_on_hand: updated[0]!.onHand,
            note: input.note ?? null,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/catalog');
  }
}

const createHarvestBatchSchema = z.object({
  variant_id: z.string().uuid(),
  batch_code: z.string().trim().min(3).max(60),
  harvest_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  on_hand: z.coerce.number().int().min(0).max(100000),
});

export async function createHarvestBatchAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'inventory:adjust',
    schema: createHarvestBatchSchema,
    rawInput: {
      variant_id: formData.get('variant_id'),
      batch_code: formData.get('batch_code'),
      harvest_date: formData.get('harvest_date'),
      expiry_date: formData.get('expiry_date'),
      on_hand: formData.get('on_hand'),
    },
    handler: async ({ tx, input, session }) => {
      const [batch] = await tx
        .insert(schema.productBatches)
        .values({
          variantId: input.variant_id,
          batchCode: input.batch_code.toUpperCase(),
          harvestDate: input.harvest_date,
          packedDate: input.harvest_date,
          expiryDate: input.expiry_date,
          onHand: input.on_hand,
          reserved: 0,
          status: 'ACTIVE',
        })
        .returning();

      if (input.on_hand > 0) {
        await tx.insert(schema.inventoryMovements).values({
          batchId: batch!.id,
          deltaOnHand: input.on_hand,
          deltaReserved: 0,
          reasonCode: 'RESTOCK',
          referenceType: 'ADMIN_NEW_BATCH',
          actorUserId: session.user.id,
          note: `Opening stock for batch ${batch!.batchCode}`,
        });
      }

      return {
        data: { batch_id: batch!.id, batch_code: batch!.batchCode },
        audit: {
          action: 'HARVEST_BATCH_CREATED',
          entityType: 'PRODUCT_BATCH',
          entityId: batch!.id,
          after: {
            variant_id: input.variant_id,
            batch_code: batch!.batchCode,
            harvest_date: input.harvest_date,
            expiry_date: input.expiry_date,
            on_hand: input.on_hand,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/catalog');
  }
}

const createProductSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    subtitle: z.string().trim().max(255).optional(),
    vendor_id: z.string().uuid(),
    category_id: z.string().uuid(),
    shipping_profile_id: z.string().uuid(),
    village_origin: z.string().trim().min(2).max(150),
    state_origin: z.string().trim().min(2).max(100),
    ingredients: z.string().trim().min(3).max(500),
    description_md: z.string().trim().min(10).max(4000),
    shelf_life_days: z.coerce.number().int().min(7).max(1095).default(180),
    is_export_eligible: z.boolean().default(false),
    image_url: z.string().trim().optional(),
    variant_label: z.string().trim().min(2).max(100),
    sku: z.string().trim().min(3).max(80),
    packaging_type: z.enum(['GLASS_JAR', 'PET_EXPORT', 'TIN', 'POUCH', 'BOX']).default('GLASS_JAR'),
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

export async function createProductWithInitialBatchAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'products:write',
    schema: createProductSchema,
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
      shelf_life_days: formData.get('shelf_life_days') || 180,
      is_export_eligible: formData.get('is_export_eligible') === 'on',
      image_url: String(formData.get('image_url') ?? '').trim() || undefined,
      variant_label: formData.get('variant_label'),
      sku: formData.get('sku'),
      packaging_type: formData.get('packaging_type') || 'GLASS_JAR',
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
          shelfLifeDays: input.shelf_life_days,
          isExportEligible: input.is_export_eligible,
          villageOrigin: input.village_origin,
          stateOrigin: input.state_origin,
          imageUrlsJson: input.image_url ? [input.image_url] : [],
          approvalStatus: 'APPROVED',
        })
        .returning();

      const [variant] = await tx
        .insert(schema.productVariants)
        .values({
          productId: product!.id,
          sku: input.sku.toUpperCase(),
          label: input.variant_label,
          packagingType: input.packaging_type,
          imageUrl: input.image_url ?? null,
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
          referenceType: 'ADMIN_NEW_PRODUCT',
          actorUserId: session.user.id,
          note: `Opening stock for ${input.sku.toUpperCase()}`,
        });
      }

      return {
        data: { product_id: product!.id, variant_id: variant!.id, batch_id: batch!.id },
        audit: {
          action: 'PRODUCT_CREATED_WITH_INITIAL_BATCH',
          entityType: 'PRODUCT',
          entityId: product!.id,
          after: {
            title: input.title,
            slug,
            sku: input.sku.toUpperCase(),
            batch_code: input.batch_code.toUpperCase(),
            initial_stock: input.initial_stock,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/catalog');
  }
}
