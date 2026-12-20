import { getDb, schema } from './index';

async function seed() {
  const db = getDb();

  console.log('Seeding First Rain Farms baseline data...');

  // 1. Five Core Product Categories
  const coreCategories = [
    { slug: 'ghee-and-oils', name: 'Pure Ghee & Cold-Pressed Oils', sortOrder: 1 },
    { slug: 'spices-and-masalas', name: 'Spices & Masalas', sortOrder: 2 },
    { slug: 'pickles-and-homemade', name: 'Traditional Pickles & Homemade Foods', sortOrder: 3 },
    { slug: 'grains-and-millets', name: 'Grains & Millets', sortOrder: 4 },
    { slug: 'fresh-produce', name: 'Fresh Produce', sortOrder: 5 },
  ];

  for (const cat of coreCategories) {
    await db
      .insert(schema.categories)
      .values(cat)
      .onConflictDoNothing({ target: schema.categories.slug });
  }

  // 2. Shipping Profiles (Pan-India Dry, Glass Fragile, Local Fresh)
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
      noDispatchWeekdays: [5, 6], // Avoid weekend hub heat for preservative-free jars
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

  // 3. Starter Storefront Settings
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
