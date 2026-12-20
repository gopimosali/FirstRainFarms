import { eq } from 'drizzle-orm';
import { CORE_CATEGORIES, SAMPLE_PRODUCTS } from '@/lib/catalog/sample-catalog';
import { getDb, schema } from './index';

async function seed() {
  const db = getDb();

  console.log('Seeding First Rain Farms baseline & flagship village catalog...');

  // 1. Five Core Product Categories
  for (let i = 0; i < CORE_CATEGORIES.length; i++) {
    const cat = CORE_CATEGORIES[i]!;
    await db
      .insert(schema.categories)
      .values({ slug: cat.slug, name: cat.name, sortOrder: i + 1 })
      .onConflictDoNothing({ target: schema.categories.slug });
  }

  // 2. Shipping Profiles
  const profiles = [
    {
      code: 'PAN_INDIA_DRY',
      name: 'Pan-India Dry Staples',
      requiresLocal: false,
      baseFeePaise: 6900,
      freeAbovePaise: 99900,
      dispatchCutoffIst: 15,
      noDispatchWeekdays: [],
    },
    {
      code: 'GLASS_FRAGILE',
      name: 'Glass Jar Eco-Safe (Hub Consolidated)',
      requiresLocal: false,
      baseFeePaise: 8900,
      freeAbovePaise: 99900,
      dispatchCutoffIst: 14,
      noDispatchWeekdays: [5, 6],
    },
    {
      code: 'LOCAL_FRESH',
      name: 'Local Fresh Harvest Delivery',
      requiresLocal: true,
      baseFeePaise: 4900,
      freeAbovePaise: 59900,
      dispatchCutoffIst: 10,
      noDispatchWeekdays: [],
    },
  ];
  for (const profile of profiles) {
    await db
      .insert(schema.shippingProfiles)
      .values(profile)
      .onConflictDoNothing({ target: schema.shippingProfiles.code });
  }

  // 3. Starter Weekly International Export Corridors & Batch
  await db
    .insert(schema.exportDispatchBatches)
    .values([
      {
        batchCode: 'INTL-2026-W52-US',
        corridor: 'US_CA',
        cutoffAt: new Date('2026-12-23T18:29:00Z'), // Wed 23:59 IST
        scheduledDispatchDate: '2026-12-25',
        courierProvider: 'SHIPROCKETX',
        status: 'OPEN',
      },
      {
        batchCode: 'INTL-2026-W52-UK',
        corridor: 'UK_EU',
        cutoffAt: new Date('2026-12-23T18:29:00Z'),
        scheduledDispatchDate: '2026-12-25',
        courierProvider: 'SHIPROCKETX',
        status: 'OPEN',
      },
    ])
    .onConflictDoNothing({ target: schema.exportDispatchBatches.batchCode });

  // 4. Verified Village Producer (First Rain Farms as sole Seller of Record -> PRINCIPAL_INVENTORY)
  await db
    .insert(schema.vendors)
    .values({
      slug: 'srinivasa-village-collective',
      businessName: 'Srinivasa Village Dairy Collective',
      contactName: 'Ramesh Rao',
      contactEmail: 'producers@firstrainfarms.com',
      contactPhone: '+919876543210',
      village: 'Tenali',
      district: 'Guntur',
      state: 'Andhra Pradesh',
      stateCode: '37',
      pickupPincode: '522201',
      pickupAddress: { line1: 'Main Village Road, Tenali', state: 'Andhra Pradesh', pincode: '522201' },
      originStoryMd:
        'A verified 14-family village producer collective supplying cultured bilona ghee, cold-pressed oils, and heirloom spices under the First Rain Farms quality seal.',
      fulfillmentMode: 'HUB_CONSOLIDATED',
      taxModel: 'PRINCIPAL_INVENTORY',
      fssaiLicenseNo: '10126000001001',
      fssaiExpiresAt: '2028-12-31',
      fssaiDocR2Key: 'vendor_kyc/sample-fssai.pdf',
      commissionBps: 1500,
      status: 'ACTIVE',
    })
    .onConflictDoNothing({ target: schema.vendors.slug });

  const [vendor] = await db
    .select()
    .from(schema.vendors)
    .where(eq(schema.vendors.slug, 'srinivasa-village-collective'))
    .limit(1);

  if (vendor) {
    const dbCategories = await db.select().from(schema.categories);
    const dbProfiles = await db.select().from(schema.shippingProfiles);
    const catBySlug = new Map(dbCategories.map((c) => [c.slug, c.id]));
    const profileByCode = new Map(dbProfiles.map((p) => [p.code, p.id]));

    for (const p of SAMPLE_PRODUCTS) {
      const categoryId = catBySlug.get(p.categorySlug);
      if (!categoryId) continue;

      await db
        .insert(schema.products)
        .values({
          vendorId: vendor.id,
          categoryId,
          slug: p.slug,
          title: p.title,
          subtitle: p.subtitle,
          descriptionMd: p.descriptionMd,
          ingredients: p.ingredients,
          shelfLifeDays: p.shelfLifeDays,
          minShippableDays: p.minShippableDays,
          minShippableDaysIntl: p.minShippableDaysIntl,
          isExportEligible: p.isExportEligible,
          restrictedCountryCodes: p.restrictedCountryCodes,
          exportHsCode: p.exportHsCode,
          storageInstructions: p.storageInstructions,
          villageOrigin: p.villageOrigin,
          stateOrigin: p.stateOrigin,
          fssaiLicenseNo: p.fssaiLicenseNo,
          imageUrlsJson: p.imageUrls,
          approvalStatus: 'APPROVED',
        })
        .onConflictDoNothing({ target: schema.products.slug });

      const [dbProd] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.slug, p.slug))
        .limit(1);
      if (!dbProd) continue;

      for (const v of p.variants) {
        const shippingProfileId = profileByCode.get(v.shippingProfileCode);
        if (!shippingProfileId) continue;

        await db
          .insert(schema.productVariants)
          .values({
            productId: dbProd.id,
            sku: v.sku,
            label: v.label,
            packagingType: v.packagingType,
            imageUrl: v.imageUrl,
            isTrialSize: v.isTrialSize,
            mrpPaise: v.mrpPaise,
            salePricePaise: v.salePricePaise,
            hsnCode: v.hsnCode,
            gstRateBps: v.gstRateBps,
            netWeightGrams: v.netWeightGrams,
            grossWeightGrams: v.grossWeightGrams,
            lengthCm: 14,
            widthCm: 14,
            heightCm: 18,
            shippingProfileId,
            isActive: true,
          })
          .onConflictDoNothing({ target: schema.productVariants.sku });

        const [dbVariant] = await db
          .select()
          .from(schema.productVariants)
          .where(eq(schema.productVariants.sku, v.sku))
          .limit(1);
        if (!dbVariant) continue;

        for (const b of v.batches) {
          await db
            .insert(schema.productBatches)
            .values({
              variantId: dbVariant.id,
              batchCode: b.batchCode,
              harvestDate: b.harvestDate,
              packedDate: b.packedDate,
              expiryDate: b.expiryDate,
              onHand: b.available,
              reserved: 0,
              status: 'ACTIVE',
            })
            .onConflictDoNothing({ target: schema.productBatches.batchCode });
        }
      }
    }
  }

  // 5. Storefront Settings
  await db
    .insert(schema.storefrontSettings)
    .values({
      key: 'announcement_bar',
      valueJson: {
        domestic_text: 'Free eco-safe shipping across India on orders above ₹999',
        export_cta: 'Weekly International Dispatch to US, UK, UAE & more — Ships every Friday',
        is_active: true,
      },
    })
    .onConflictDoNothing({ target: schema.storefrontSettings.key });

  console.log('Seed completed cleanly.');
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
