import { eq } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

const variantInputSchema = z
  .object({
    id: z.string().uuid().optional(),
    label: z.string().trim().min(1, 'Enter a pack size or variation name (e.g. 500 ml Jar)').max(100),
    sku: z
      .string()
      .trim()
      .min(2, 'Enter a short product code / SKU')
      .max(80)
      .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, numbers, hyphens, or underscores'),
    packaging_type: z.enum(['GLASS_JAR', 'PET_EXPORT', 'TIN', 'POUCH', 'BOX']).default('GLASS_JAR'),
    image_url: z.string().trim().optional().nullable(),
    is_trial_size: z.boolean().default(false),
    mrp_rupees: z.number().positive('Original price must be greater than 0'),
    sale_price_rupees: z.number().positive('Selling price must be greater than 0'),
    hsn_code: z.string().trim().min(4, 'Enter a valid 4–8 digit HSN code').max(20).default('0910'),
    gst_rate_bps: z
      .number()
      .int()
      .refine((v) => [0, 500, 1200, 1800, 2800].includes(v), 'Select a valid GST tax rate')
      .default(500),
    net_weight_grams: z.number().int().min(10, 'Weight must be at least 10g').max(50000).default(500),
    gross_weight_grams: z.number().int().min(10, 'Packed weight must be at least 10g').max(50000).default(600),
    length_cm: z.number().int().min(2).max(120).default(12),
    width_cm: z.number().int().min(2).max(120).default(12),
    height_cm: z.number().int().min(2).max(120).default(16),
    shipping_profile_id: z.string().uuid('Choose a shipping method'),
    is_active: z.boolean().default(true),
    is_made_to_order: z.boolean().default(false),
    made_to_order_dispatch_days: z.number().int().min(1).max(14).default(2),
    harvest_window_capacity: z.number().int().min(0).max(100000).default(0),
    opening_stock: z.number().int().min(0).max(100000).default(0),
    batch_code: z.string().trim().max(60).optional(),
    harvest_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .refine((v) => v.sale_price_rupees <= v.mrp_rupees, {
    message: 'Selling price cannot be higher than the original price (MRP)',
    path: ['sale_price_rupees'],
  })
  .refine((v) => !v.is_made_to_order || v.opening_stock === 0, {
    message: 'Made-to-order variants cannot have opening batch stock',
    path: ['opening_stock'],
  })
  .refine((v) => v.is_made_to_order || v.harvest_window_capacity === 0, {
    message: 'Harvest-window capacity is only for made-to-order variants',
    path: ['harvest_window_capacity'],
  });

const journeyStepInputSchema = z.object({
  label: z.string().trim().max(60).optional(),
  title: z.string().trim().max(140).optional(),
  narrative: z.string().trim().max(600).optional(),
  whyItMatters: z.string().trim().max(300).optional(),
  imageUrl: z.string().trim().max(500).optional(),
  caption: z.string().trim().max(200).optional(),
});

export function normalizeJourneySteps(
  steps: Array<z.infer<typeof journeyStepInputSchema>> | null | undefined,
) {
  if (!steps || steps.length === 0) return null;
  const cleaned = steps.slice(0, 4).map((s) => ({
    ...(s.label ? { label: s.label } : {}),
    ...(s.title ? { title: s.title } : {}),
    ...(s.narrative ? { narrative: s.narrative } : {}),
    ...(s.whyItMatters ? { whyItMatters: s.whyItMatters } : {}),
    ...(s.imageUrl ? { imageUrl: s.imageUrl } : {}),
    ...(s.caption ? { caption: s.caption } : {}),
  }));
  const hasAnyValue = cleaned.some((s) => Object.keys(s).length > 0);
  return hasAnyValue ? cleaned : null;
}

export const productEditorPayloadSchema = z.object({
  title: z.string().trim().min(3, 'Enter a product name (at least 3 characters)').max(200),
  slug: z
    .string()
    .trim()
    .max(150)
    .regex(/^[a-z0-9-]*$/, 'Web address can only use lowercase letters, numbers, and hyphens')
    .optional(),
  subtitle: z.string().trim().max(255).optional().default(''),
  description_md: z.string().trim().min(10, 'Write a short product description (at least 10 characters)').max(8000),
  ingredients: z.string().trim().min(2, 'List the ingredients or contents').max(1000),
  category_id: z.string().uuid('Select a product category'),
  vendor_id: z.string().uuid('Select a village producer').optional(),
  village_origin: z.string().trim().min(2, 'Enter the village or town origin').max(150),
  state_origin: z.string().trim().min(2, 'Enter the state origin').max(100),
  storage_instructions: z.string().trim().max(255).optional().default(''),
  shelf_life_days: z.number().int().min(7).max(1095).default(180),
  min_shippable_days: z.number().int().min(1).max(365).default(15),
  min_shippable_days_intl: z.number().int().min(15).max(365).default(75),
  is_export_eligible: z.boolean().default(false),
  export_hs_code: z.string().trim().max(20).optional().default(''),
  restricted_country_codes: z.array(z.string().trim().length(2)).default([]),
  image_urls: z.array(z.string().trim().min(1)).default([]),
  journey_steps: z.array(journeyStepInputSchema).max(4).optional().nullable(),
  is_seasonal: z.boolean().default(false),
  season_label: z.string().trim().max(80).optional().nullable(),
  season_starts_on: z
    .string()
    .trim()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Enter a valid season start date (YYYY-MM-DD)')
    .optional()
    .nullable(),
  season_ends_on: z
    .string()
    .trim()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Enter a valid season end date (YYYY-MM-DD)')
    .optional()
    .nullable(),
  estimated_dispatch_date: z
    .string()
    .trim()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Enter a valid estimated dispatch date (YYYY-MM-DD)')
    .optional()
    .nullable(),
  intent: z.enum(['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED']).default('DRAFT'),
  variants: z.array(variantInputSchema).min(1, 'At least one price & pack size is required'),
}).superRefine((input, ctx) => {
  if (input.is_export_eligible && input.variants.some((variant) => variant.is_made_to_order)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['is_export_eligible'],
      message: 'Made-to-order harvest windows are available for domestic orders only',
    });
  }
  if (input.is_seasonal) {
    const start = input.season_starts_on?.trim() || '';
    const end = input.season_ends_on?.trim() || '';
    if (!start) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['season_starts_on'],
        message: 'Select the date when seasonal ordering opens',
      });
    }
    if (!end) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['season_ends_on'],
        message: 'Select the date when seasonal ordering closes',
      });
    }
    if (start && end && end < start) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['season_ends_on'],
        message: 'Season end date must be on or after the season start date',
      });
    }
  }
});

export async function POST(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });
  }
  if (!session.permissions.has('products:write')) {
    return NextResponse.json(
      { ok: false, error: 'You do not have permission to create products.' },
      { status: 403 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = productEditorPayloadSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'form';
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Please check the highlighted fields.',
        fieldErrors,
      },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const missingInitialWindow = input.variants.some(
    (variant) => variant.is_made_to_order && variant.harvest_window_capacity < 1,
  );
  if (missingInitialWindow) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Set an opening harvest-window capacity for each made-to-order variant.',
        fieldErrors: { 'variants.harvest_window_capacity': 'Enter a capacity of at least 1 pack.' },
      },
      { status: 400 },
    );
  }
  const isVendor = Boolean(session.user.vendorId);
  const effectiveVendorId = isVendor ? session.user.vendorId! : input.vendor_id;

  if (!effectiveVendorId) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Select a village producer / vendor.',
        fieldErrors: { vendor_id: 'Select a village producer / vendor.' },
      },
      { status: 400 },
    );
  }

  // Enforce strict role-based publishing rules:
  // Vendors can ONLY save as DRAFT or submit as PENDING_REVIEW (never bypass approval)
  const canApprove = !isVendor && session.permissions.has('products:approve');
  const effectiveStatus = isVendor
    ? input.intent === 'DRAFT'
      ? 'DRAFT'
      : 'PENDING_REVIEW'
    : input.intent === 'APPROVED' && !canApprove
      ? 'PENDING_REVIEW'
      : input.intent;

  const reqHeaders = await headers();
  const ipAddress =
    reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    reqHeaders.get('x-real-ip') ??
    null;

  const todayIso = getTodayIstIso();
  const db = getDb();

  try {
    const created = await db.transaction(async (tx) => {
      const [vendor] = await tx
        .select({
          id: schema.vendors.id,
          village: schema.vendors.village,
          state: schema.vendors.state,
          fssaiLicenseNo: schema.vendors.fssaiLicenseNo,
        })
        .from(schema.vendors)
        .where(eq(schema.vendors.id, effectiveVendorId))
        .limit(1);

      if (!vendor) throw new Error('VENDOR_NOT_FOUND: Selected village producer does not exist.');

      const effectiveVillage = isVendor ? vendor.village : input.village_origin;
      const effectiveState = isVendor ? vendor.state : input.state_origin;

      const rawSlug = (input.slug || input.title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 120);

      // Ensure unique slug gracefully — prefer village-qualified slug (e.g. drumsticks-tenali) on collision
      const [existingSlug] = await tx
        .select({ id: schema.products.id })
        .from(schema.products)
        .where(eq(schema.products.slug, rawSlug))
        .limit(1);

      let finalSlug = rawSlug;
      if (existingSlug) {
        const villageSlug = (effectiveVillage.split(',')[0] ?? '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 40);
        const villageCandidate =
          villageSlug && !rawSlug.endsWith(`-${villageSlug}`)
            ? `${rawSlug}-${villageSlug}`.slice(0, 140)
            : '';

        if (villageCandidate) {
          const [existingVillageSlug] = await tx
            .select({ id: schema.products.id })
            .from(schema.products)
            .where(eq(schema.products.slug, villageCandidate))
            .limit(1);
          finalSlug = existingVillageSlug
            ? `${villageCandidate}-${Date.now().toString(36).slice(-4)}`.slice(0, 150)
            : villageCandidate;
        } else {
          finalSlug = `${rawSlug}-${Date.now().toString(36).slice(-4)}`.slice(0, 150);
        }
      }

      const [product] = await tx
        .insert(schema.products)
        .values({
          vendorId: vendor.id,
          categoryId: input.category_id,
          slug: finalSlug,
          title: input.title,
          subtitle: input.subtitle || null,
          descriptionMd: input.description_md,
          ingredients: input.ingredients,
          storageInstructions: input.storage_instructions || null,
          shelfLifeDays: input.shelf_life_days,
          minShippableDays: input.min_shippable_days,
          minShippableDaysIntl: input.min_shippable_days_intl,
          isExportEligible: input.is_export_eligible,
          restrictedCountryCodes: input.restricted_country_codes.map((c) => c.toUpperCase()),
          exportHsCode: input.export_hs_code || null,
          villageOrigin: effectiveVillage,
          stateOrigin: effectiveState,
          fssaiLicenseNo: vendor.fssaiLicenseNo,
          imageUrlsJson: input.image_urls,
          journeyStepsJson: normalizeJourneySteps(input.journey_steps),
          isSeasonal: input.is_seasonal,
          seasonLabel: input.is_seasonal ? (input.season_label?.trim() || null) : null,
          seasonStartsOn: input.is_seasonal ? (input.season_starts_on?.trim() || null) : null,
          seasonEndsOn: input.is_seasonal ? (input.season_ends_on?.trim() || null) : null,
          estimatedDispatchDate: input.is_seasonal
            ? (input.estimated_dispatch_date?.trim() || null)
            : null,
          approvalStatus: effectiveStatus,
        })
        .returning();

      const seenSubmittedSkus = new Set<string>();
      for (const v of input.variants) {
        const skuUpper = v.sku.toUpperCase();
        if (seenSubmittedSkus.has(skuUpper)) {
          throw new Error(
            `DUPLICATE_SKU: Two variations on this product share code "${skuUpper}". Give each variation a unique code.`,
          );
        }
        seenSubmittedSkus.add(skuUpper);
      }

      const createdVariantIds: string[] = [];

      for (let i = 0; i < input.variants.length; i++) {
        const v = input.variants[i]!;
        const skuUpper = v.sku.toUpperCase();

        // Friendly duplicate SKU check
        const [dupSku] = await tx
          .select({ id: schema.productVariants.id })
          .from(schema.productVariants)
          .where(eq(schema.productVariants.sku, skuUpper))
          .limit(1);
        if (dupSku) {
          throw new Error(`DUPLICATE_SKU: Product code "${skuUpper}" is already used by another item.`);
        }

        const [variant] = await tx
          .insert(schema.productVariants)
          .values({
            productId: product!.id,
            sku: skuUpper,
            label: v.label,
            packagingType: v.packaging_type,
            imageUrl: v.image_url || input.image_urls[0] || null,
            isTrialSize: v.is_trial_size,
            mrpPaise: Math.round(v.mrp_rupees * 100),
            salePricePaise: Math.round(v.sale_price_rupees * 100),
            hsnCode: v.hsn_code,
            gstRateBps: v.gst_rate_bps,
            netWeightGrams: v.net_weight_grams,
            grossWeightGrams: v.gross_weight_grams,
            lengthCm: v.length_cm,
            widthCm: v.width_cm,
            heightCm: v.height_cm,
            shippingProfileId: v.shipping_profile_id,
            isMadeToOrder: v.is_made_to_order,
            madeToOrderDispatchDays: v.made_to_order_dispatch_days,
            isActive: v.is_active,
          })
          .returning();

        createdVariantIds.push(variant!.id);

        if (v.is_made_to_order) {
          await tx.insert(schema.madeToOrderWindows).values({
            variantId: variant!.id,
            capacity: v.harvest_window_capacity,
            createdBy: session.user.id,
          });
          continue;
        }

        const harvestDate = v.harvest_date || todayIso;
        const expiryDate = v.expiry_date || addDaysIso(harvestDate, input.shelf_life_days);
        const rawBatch = (
          v.batch_code?.trim() ||
          `FRF-${skuUpper.replace(/[^A-Z0-9]/g, '').slice(0, 8)}-${todayIso.slice(2, 7).replace('-', '')}${String.fromCharCode(65 + (i % 26))}`
        ).toUpperCase();

        const [dupBatch] = await tx
          .select({ id: schema.productBatches.id })
          .from(schema.productBatches)
          .where(eq(schema.productBatches.batchCode, rawBatch))
          .limit(1);
        const finalBatchCode = dupBatch
          ? `${rawBatch}-${Date.now().toString(36).slice(-3).toUpperCase()}`
          : rawBatch;

        const [batch] = await tx
          .insert(schema.productBatches)
          .values({
            variantId: variant!.id,
            batchCode: finalBatchCode,
            harvestDate,
            packedDate: harvestDate,
            expiryDate,
            onHand: v.opening_stock,
            reserved: 0,
            status: 'ACTIVE',
          })
          .returning();

        if (v.opening_stock > 0) {
          await tx.insert(schema.inventoryMovements).values({
            batchId: batch!.id,
            deltaOnHand: v.opening_stock,
            deltaReserved: 0,
            reasonCode: 'RESTOCK',
            referenceType: isVendor ? 'VENDOR_PRODUCT_CREATE' : 'ADMIN_PRODUCT_CREATE',
            actorUserId: session.user.id,
            note: `Opening stock for ${skuUpper}`,
          });
        }
      }

      await tx.insert(schema.auditLogs).values({
        actorUserId: session.user.id,
        action: isVendor ? 'VENDOR_PRODUCT_CREATED' : 'ADMIN_PRODUCT_CREATED',
        entityType: 'PRODUCT',
        entityId: product!.id,
        afterJson: {
          title: input.title,
          slug: finalSlug,
          approval_status: effectiveStatus,
          variant_count: createdVariantIds.length,
          is_seasonal: input.is_seasonal,
          season_starts_on: input.is_seasonal ? (input.season_starts_on?.trim() || null) : null,
          season_ends_on: input.is_seasonal ? (input.season_ends_on?.trim() || null) : null,
        },
        ipAddress,
      });

      return { id: product!.id, slug: finalSlug, approvalStatus: effectiveStatus };
    });

    revalidateTag('catalog', 'max');
    revalidatePath('/admin/products');
    revalidatePath('/vendor/products');
    revalidatePath('/staff/approvals');
    revalidatePath('/seasonal');

    return NextResponse.json({ ok: true, product: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not save product.';
    const cleanMsg = msg.includes(': ') ? msg.split(': ').slice(1).join(': ') : msg;
    const status = msg.startsWith('DUPLICATE_SKU') ? 409 : 422;
    return NextResponse.json({ ok: false, error: cleanMsg }, { status });
  }
}
