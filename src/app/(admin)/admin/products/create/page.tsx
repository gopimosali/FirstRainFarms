import { asc } from 'drizzle-orm';
import { ProductEditorWorkspace } from '@/components/console/product-editor/ProductEditorWorkspace';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getCentralMediaLibrary } from '@/lib/media/library';
import { getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function AdminCreateProductPage() {
  const session = await requirePermission('products:write');
  const canPublishDirectly = session.permissions.has('products:approve');
  const db = getDb();

  const [vendors, categories, profiles, mediaLibrary] = await Promise.all([
    db.select().from(schema.vendors).orderBy(asc(schema.vendors.businessName)),
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
    db.select().from(schema.shippingProfiles).orderBy(asc(schema.shippingProfiles.name)),
    getCentralMediaLibrary(),
  ]);

  const todayIso = getTodayIstIso();
  const r2Configured = Boolean(process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY);

  return (
    <ProductEditorWorkspace
      mode="create"
      role="admin"
      canPublishDirectly={canPublishDirectly}
      backHref="/admin/products"
      backLabel="Back to Products"
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      vendors={vendors.map((v) => ({
        id: v.id, name: `${v.businessName} (${v.village})`, village: v.village, state: v.state,
      }))}
      shippingProfiles={profiles.map((p) => ({ id: p.id, name: p.name }))}
      mediaLibrary={mediaLibrary.map((m) => ({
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
        categoryId: categories.length === 1 ? categories[0]!.id : '',
        vendorId: vendors.length === 1 ? vendors[0]!.id : '',
        villageOrigin: vendors.length === 1 ? vendors[0]!.village : '',
        stateOrigin: vendors.length === 1 ? vendors[0]!.state : '',
        storageInstructions: 'Store in a cool, dry place away from direct sunlight.',
        shelfLifeDays: 180,
        minShippableDays: 15,
        minShippableDaysIntl: 75,
        isExportEligible: false,
        exportHsCode: '',
        restrictedCountryCodes: [],
        imageUrls: [],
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
            openingStock: '0',
            batchCode: '',
            harvestDate: todayIso,
            expiryDate: '',
          },
        ],
      }}
    />
  );
}
