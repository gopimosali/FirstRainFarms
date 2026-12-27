import { and, eq, ne, sql } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';
import { normalizeJourneySteps, productEditorPayloadSchema } from '../route';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });
  }
  if (!session.permissions.has('products:write')) {
    return NextResponse.json(
      { ok: false, error: 'You do not have permission to edit products.' },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ ok: false, error: 'Invalid product ID.' }, { status: 400 });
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
  const isVendor = Boolean(session.user.vendorId);
  const canApprove = !isVendor && session.permissions.has('products:approve');

  const reqHeaders = await headers();
  const ipAddress =
    reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    reqHeaders.get('x-real-ip') ??
    null;

  const todayIso = getTodayIstIso();
  const db = getDb();

  try {
    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.products)
        .where(
          isVendor
            ? and(eq(schema.products.id, id), eq(schema.products.vendorId, session.user.vendorId!))
            : eq(schema.products.id, id),
        )
        .limit(1);

      if (!existing) {
        throw new Error('PRODUCT_NOT_FOUND: Product not found or access denied.');
      }

      // Vendor cannot self-approve a product; keep existing status if already APPROVED or submit for review
      const effectiveStatus = isVendor
        ? input.intent === 'DRAFT'
          ? 'DRAFT'
          : existing.approvalStatus === 'APPROVED'
            ? 'APPROVED'
            : 'PENDING_REVIEW'
        : input.intent === 'APPROVED' && !canApprove
          ? existing.approvalStatus
          : input.intent;

      const nextSlug =
        input.slug && input.slug.length >= 2
          ? input.slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-')
          : existing.slug;

      if (nextSlug !== existing.slug) {
        const [dupSlug] = await tx
          .select({ id: schema.products.id })
          .from(schema.products)
          .where(eq(schema.products.slug, nextSlug))
          .limit(1);
        if (dupSlug && dupSlug.id !== existing.id) {
          throw new Error(`DUPLICATE_SLUG: Web address "/products/${nextSlug}" is already taken.`);
        }
      }

      await tx
        .update(schema.products)
        .set({
          title: input.title,
          slug: nextSlug,
          subtitle: input.subtitle || null,
          descriptionMd: input.description_md,
          ingredients: input.ingredients,
          categoryId: input.category_id,
          vendorId: isVendor ? existing.vendorId : (input.vendor_id ?? existing.vendorId),
          villageOrigin: isVendor ? existing.villageOrigin : input.village_origin,
          stateOrigin: isVendor ? existing.stateOrigin : input.state_origin,
          storageInstructions: input.storage_instructions || null,
          shelfLifeDays: input.shelf_life_days,
          minShippableDays: input.min_shippable_days,
          minShippableDaysIntl: input.min_shippable_days_intl,
          isExportEligible: input.is_export_eligible,
          restrictedCountryCodes: input.restricted_country_codes.map((c) => c.toUpperCase()),
          exportHsCode: input.export_hs_code || null,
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
        .where(eq(schema.products.id, existing.id));

      if (!input.variants.some((v) => v.is_active)) {
        throw new Error(
          'AT_LEAST_ONE_ACTIVE_VARIANT: Keep at least one active variation on this product.',
        );
      }

      // Ensure submitted variations don't reuse the same SKU twice in one request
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

      const submittedVariantIds = new Set(
        input.variants.map((v) => v.id).filter((vid): vid is string => Boolean(vid)),
      );
      const savedVariants: Array<{ id: string; sku: string }> = [];

      // Upsert variants cleanly: update existing variant rows, insert newly generated variations
      for (let i = 0; i < input.variants.length; i++) {
        const v = input.variants[i]!;
        const skuUpper = v.sku.toUpperCase();
        let targetVariantId = v.id;

        if (!targetVariantId) {
          const [dupSku] = await tx
            .select({
              id: schema.productVariants.id,
              productId: schema.productVariants.productId,
            })
            .from(schema.productVariants)
            .where(eq(schema.productVariants.sku, skuUpper))
            .limit(1);

          if (dupSku) {
            // Re-attach cleanly when saving a just-created variation on this same product
            // whose client state didn't yet have its DB UUID
            if (dupSku.productId === existing.id && !submittedVariantIds.has(dupSku.id)) {
              targetVariantId = dupSku.id;
              submittedVariantIds.add(dupSku.id);
            } else {
              throw new Error(`DUPLICATE_SKU: Product code "${skuUpper}" is already used.`);
            }
          }
        }

        if (targetVariantId) {
          const [existingVariant] = await tx
            .select()
            .from(schema.productVariants)
            .where(
              and(
                eq(schema.productVariants.id, targetVariantId),
                eq(schema.productVariants.productId, existing.id),
              ),
            )
            .limit(1);
          if (!existingVariant) throw new Error('VARIANT_NOT_FOUND');

          const [otherWithSku] = await tx
            .select({ id: schema.productVariants.id })
            .from(schema.productVariants)
            .where(
              and(
                eq(schema.productVariants.sku, skuUpper),
                ne(schema.productVariants.id, targetVariantId),
              ),
            )
            .limit(1);
          if (otherWithSku) {
            throw new Error(`DUPLICATE_SKU: Product code "${skuUpper}" is already used.`);
          }

          if (v.is_made_to_order && !existingVariant.isMadeToOrder) {
            const [stockedBatch] = await tx
              .select({ id: schema.productBatches.id })
              .from(schema.productBatches)
              .where(
                and(
                  eq(schema.productBatches.variantId, targetVariantId),
                  eq(schema.productBatches.status, 'ACTIVE'),
                  sql`(${schema.productBatches.onHand} > 0 OR ${schema.productBatches.reserved} > 0)`,
                ),
              )
              .limit(1);
            if (stockedBatch) {
              throw new Error('MTO_VARIANT_HAS_STOCK: Clear physical stock before enabling made-to-order.');
            }
          }

          if ((!v.is_made_to_order || !v.is_active) && existingVariant.isMadeToOrder) {
            await tx
              .update(schema.madeToOrderWindows)
              .set({ status: 'CLOSED', closedAt: new Date() })
              .where(
                and(
                  eq(schema.madeToOrderWindows.variantId, targetVariantId),
                  eq(schema.madeToOrderWindows.status, 'OPEN'),
                ),
              );
          }

          await tx
            .update(schema.productVariants)
            .set({
              label: v.label,
              sku: skuUpper,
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
            .where(
              and(
                eq(schema.productVariants.id, targetVariantId),
                eq(schema.productVariants.productId, existing.id),
              ),
            );

          if (v.is_active && v.is_made_to_order && v.harvest_window_capacity > 0) {
            const [openWindow] = await tx
              .select({ id: schema.madeToOrderWindows.id })
              .from(schema.madeToOrderWindows)
              .where(
                and(
                  eq(schema.madeToOrderWindows.variantId, targetVariantId),
                  eq(schema.madeToOrderWindows.status, 'OPEN'),
                ),
              )
              .limit(1);
            if (openWindow) {
              // Top up existing open harvest window cleanly instead of blocking multi-variation saves
              await tx
                .update(schema.madeToOrderWindows)
                .set({
                  capacity: sql`${schema.madeToOrderWindows.capacity} + ${v.harvest_window_capacity}`,
                })
                .where(eq(schema.madeToOrderWindows.id, openWindow.id));
            } else {
              await tx.insert(schema.madeToOrderWindows).values({
                variantId: targetVariantId,
                capacity: v.harvest_window_capacity,
                createdBy: session.user.id,
              });
            }
          }

          savedVariants.push({ id: targetVariantId, sku: skuUpper });
        } else {
          if (v.is_made_to_order && v.harvest_window_capacity < 1) {
            throw new Error('MTO_WINDOW_CAPACITY_REQUIRED: Set capacity for each new made-to-order variant.');
          }

          const [createdVar] = await tx
            .insert(schema.productVariants)
            .values({
              productId: existing.id,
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

          savedVariants.push({ id: createdVar!.id, sku: skuUpper });

          if (v.is_made_to_order) {
            await tx.insert(schema.madeToOrderWindows).values({
              variantId: createdVar!.id,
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
              variantId: createdVar!.id,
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
              referenceType: isVendor ? 'VENDOR_VARIANT_ADD' : 'ADMIN_VARIANT_ADD',
              actorUserId: session.user.id,
              note: `Opening stock for ${skuUpper}`,
            });
          }
        }
      }

      await tx.insert(schema.auditLogs).values({
        actorUserId: session.user.id,
        action: isVendor ? 'VENDOR_PRODUCT_UPDATED' : 'ADMIN_PRODUCT_UPDATED',
        entityType: 'PRODUCT',
        entityId: existing.id,
        beforeJson: {
          title: existing.title,
          approval_status: existing.approvalStatus,
          is_seasonal: existing.isSeasonal,
          season_starts_on: existing.seasonStartsOn,
          season_ends_on: existing.seasonEndsOn,
        },
        afterJson: {
          title: input.title,
          slug: nextSlug,
          approval_status: effectiveStatus,
          variant_count: input.variants.length,
          is_seasonal: input.is_seasonal,
          season_starts_on: input.is_seasonal ? (input.season_starts_on?.trim() || null) : null,
          season_ends_on: input.is_seasonal ? (input.season_ends_on?.trim() || null) : null,
        },
        ipAddress,
      });

      return {
        id: existing.id,
        slug: nextSlug,
        approvalStatus: effectiveStatus,
        variants: savedVariants,
      };
    });

    revalidateTag('catalog', 'max');
    revalidatePath('/admin/products');
    revalidatePath(`/admin/products/${id}`);
    revalidatePath('/vendor/products');
    revalidatePath('/seasonal');

    return NextResponse.json({ ok: true, product: updated }, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not update product.';
    const cleanMsg = msg.includes(': ') ? msg.split(': ').slice(1).join(': ') : msg;
    const status = msg.startsWith('PRODUCT_NOT_FOUND')
      ? 404
      : msg.startsWith('DUPLICATE_')
        ? 409
        : 422;
    return NextResponse.json({ ok: false, error: cleanMsg }, { status });
  }
}
