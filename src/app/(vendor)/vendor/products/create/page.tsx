import { asc, eq } from 'drizzle-orm';
import { ProductEditorWorkspace } from '@/components/console/product-editor/ProductEditorWorkspace';
import { requireVendorScope } from '@/lib/auth/guards';
import { formatHierarchicalCategoryOptions } from '@/lib/catalog/categories';
import { getDb, schema } from '@/lib/db';
import { getCentralMediaLibrary } from '@/lib/media/library';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function VendorCreateProductPage() {
  const { vendorId } = await requireVendorScope('products:write');
  const db = getDb();

  const [[vendor], categories, profiles, vendorMedia] = await Promise.all([
    db.select().from(schema.vendors).where(eq(schema.vendors.id, vendorId)).limit(1),
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
    db.select().from(schema.shippingProfiles).orderBy(asc(schema.shippingProfiles.name)),
    getCentralMediaLibrary({ vendorId, includeUsage: false }),
  ]);

  const todayIso = getTodayIstIso();
  const sixMonthsIso = addDaysIso(todayIso, 180);
  const r2Configured = Boolean(process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY);

  const categoryOptions = formatHierarchicalCategoryOptions(categories, { activeOnly: true });

  return (
    <ProductEditorWorkspace
      mode="create"
      role="vendor"
      canPublishDirectly={false}
      backHref="/vendor/products"
      backLabel="Back to My Products"
      vendorDisplayName={vendor?.businessName}
      categories={categoryOptions}
      vendors={[]}
      shippingProfiles={profiles.map((p) => ({ id: p.id, name: p.name }))}
      mediaLibrary={vendorMedia.map((m) => ({
        url: m.url,
        filename: m.filename,
        altText: m.altText,
      }))}
      r2Configured={r2Configured}
      initialData={{
        title: '',
        slug: '',
        subtitle: '',
        descriptionMd: '',
        ingredients: '',
        categoryId: categoryOptions[0]?.id ?? '',
        vendorId,
        villageOrigin: vendor?.village ?? '',
        stateOrigin: vendor?.state ?? '',
        storageInstructions: 'Store in a cool, dry place away from sunlight.',
        shelfLifeDays: 180,
        minShippableDays: 15,
        minShippableDaysIntl: 75,
        isExportEligible: false,
        exportHsCode: '',
        restrictedCountryCodes: [],
        imageUrls: [],
        isSeasonal: false,
        seasonLabel: '',
        seasonStartsOn: '',
        seasonEndsOn: '',
        estimatedDispatchDate: '',
        approvalStatus: 'DRAFT',
        variants: [
          {
            label: '500 g Pack',
            sku: '',
            packagingType: 'GLASS_JAR',
            imageUrl: '',
            isTrialSize: false,
            mrpRupees: '',
            salePriceRupees: '',
            hsnCode: '0910',
            gstRateBps: 500,
            netWeightGrams: '500',
            grossWeightGrams: '620',
            lengthCm: '12',
            widthCm: '12',
            heightCm: '16',
            shippingProfileId: profiles[0]?.id ?? '',
            isActive: true,
            isMadeToOrder: false,
            madeToOrderDispatchDays: '1',
            harvestWindowCapacity: '0',
            openingStock: '20',
            batchCode: '',
            harvestDate: todayIso,
            expiryDate: sixMonthsIso,
          },
        ],
      }}
    />
  );
}
