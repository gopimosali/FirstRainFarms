import { and, asc, eq, inArray } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { ProductEditorWorkspace } from '@/components/console/product-editor/ProductEditorWorkspace';
import { type PackagingType } from '@/components/console/product-editor/types';
import { requireVendorScope } from '@/lib/auth/guards';
import { formatHierarchicalCategoryOptions } from '@/lib/catalog/categories';
import { remainingMadeToOrderCapacity } from '@/lib/checkout/made-to-order-rules';
import { getDb, schema } from '@/lib/db';
import { getCentralMediaLibrary } from '@/lib/media/library';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function VendorEditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { vendorId } = await requireVendorScope('products:write');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [[vendor], [product], variants, categories, profiles, vendorMedia] = await Promise.all([
    db.select().from(schema.vendors).where(eq(schema.vendors.id, vendorId)).limit(1),
    db
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.id, id), eq(schema.products.vendorId, vendorId)))
      .limit(1),
    db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.productId, id))
      .orderBy(asc(schema.productVariants.salePricePaise)),
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
    db.select().from(schema.shippingProfiles).orderBy(asc(schema.shippingProfiles.name)),
    getCentralMediaLibrary({ vendorId, includeUsage: false }),
  ]);

  if (!product) notFound();

  const mtoVariantIds = variants.filter((v) => v.isMadeToOrder && v.isActive).map((v) => v.id);
  const openMtoWindows =
    mtoVariantIds.length > 0
      ? await db
          .select({
            capacity: schema.madeToOrderWindows.capacity,
            reserved: schema.madeToOrderWindows.reserved,
            committed: schema.madeToOrderWindows.committed,
          })
          .from(schema.madeToOrderWindows)
          .where(
            and(
              inArray(schema.madeToOrderWindows.variantId, mtoVariantIds),
              eq(schema.madeToOrderWindows.status, 'OPEN'),
            ),
          )
      : [];
  const mtoAvailableTotal = openMtoWindows.reduce(
    (sum, w) => sum + remainingMadeToOrderCapacity(w),
    0,
  );

  const todayIso = getTodayIstIso();
  const sixMonthsIso = addDaysIso(todayIso, product.shelfLifeDays);
  const r2Configured = Boolean(process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY);

  return (
    <ProductEditorWorkspace
      mode="edit"
      role="vendor"
      canPublishDirectly={false}
      backHref="/vendor/products"
      backLabel="Back to My Products"
      vendorDisplayName={vendor?.businessName}
      categories={formatHierarchicalCategoryOptions(categories, {
        activeOnly: true,
        preserveId: product.categoryId,
      })}
      vendors={[]}
      shippingProfiles={profiles.map((p) => ({ id: p.id, name: p.name }))}
      mediaLibrary={vendorMedia.map((m) => ({
        url: m.url,
        filename: m.filename,
        altText: m.altText,
      }))}
      r2Configured={r2Configured}
      initialData={{
        id: product.id,
        title: product.title,
        slug: product.slug,
        subtitle: product.subtitle ?? '',
        descriptionMd: product.descriptionMd,
        ingredients: product.ingredients,
        categoryId: product.categoryId,
        vendorId,
        villageOrigin: product.villageOrigin,
        stateOrigin: product.stateOrigin,
        storageInstructions: product.storageInstructions ?? '',
        shelfLifeDays: product.shelfLifeDays,
        minShippableDays: product.minShippableDays,
        minShippableDaysIntl: product.minShippableDaysIntl,
        isExportEligible: product.isExportEligible,
        exportHsCode: product.exportHsCode ?? '',
        restrictedCountryCodes: product.restrictedCountryCodes ?? [],
        imageUrls: product.imageUrlsJson ?? [],
        journeySteps: (product.journeyStepsJson ?? []).map((s) => ({
          label: s?.label ?? '',
          title: s?.title ?? '',
          narrative: s?.narrative ?? '',
          whyItMatters: s?.whyItMatters ?? '',
          imageUrl: s?.imageUrl ?? '',
          caption: s?.caption ?? '',
        })),
        isSeasonal: product.isSeasonal,
        seasonLabel: product.seasonLabel ?? '',
        seasonStartsOn: product.seasonStartsOn ?? '',
        seasonEndsOn: product.seasonEndsOn ?? '',
        estimatedDispatchDate: product.estimatedDispatchDate ?? '',
        approvalStatus: product.approvalStatus as
          | 'DRAFT'
          | 'PENDING_REVIEW'
          | 'APPROVED'
          | 'REJECTED'
          | 'ARCHIVED',
        mtoAvailableTotal,
        variants: variants.map((v) => ({
          id: v.id,
          label: v.label,
          sku: v.sku,
          packagingType: v.packagingType as PackagingType,
          imageUrl: v.imageUrl ?? '',
          isTrialSize: v.isTrialSize,
          mrpRupees: String(Math.round(v.mrpPaise / 100)),
          salePriceRupees: String(Math.round(v.salePricePaise / 100)),
          hsnCode: v.hsnCode,
          gstRateBps: v.gstRateBps,
          netWeightGrams: String(v.netWeightGrams),
          grossWeightGrams: String(v.grossWeightGrams),
          lengthCm: String(v.lengthCm),
          widthCm: String(v.widthCm),
          heightCm: String(v.heightCm),
          shippingProfileId: v.shippingProfileId,
          isActive: v.isActive,
          isMadeToOrder: v.isMadeToOrder,
          madeToOrderDispatchDays: String(v.madeToOrderDispatchDays),
          harvestWindowCapacity: '0',
          openingStock: '0',
          batchCode: '',
          harvestDate: todayIso,
          expiryDate: sixMonthsIso,
        })),
      }}
    />
  );
}
