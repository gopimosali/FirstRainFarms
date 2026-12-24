import { getDb, schema } from './index';

const BASELINE_CATEGORIES = [
  { slug: 'ghee-and-oils', name: 'Pure Ghee & Cold-Pressed Oils' },
  { slug: 'spices-and-masalas', name: 'Spices & Masalas' },
  { slug: 'pickles-and-homemade', name: 'Traditional Pickles & Homemade Foods' },
  { slug: 'grains-and-millets', name: 'Grains & Millets' },
  { slug: 'fresh-produce', name: 'Fresh Produce' },
] as const;

async function seed() {
  const db = getDb();

  console.log('Seeding First Rain Farms baseline categories, shipping profiles, and settings...');

  // 1. Baseline Categories
  for (let i = 0; i < BASELINE_CATEGORIES.length; i++) {
    const cat = BASELINE_CATEGORIES[i]!;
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

  // 4. Storefront Settings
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
