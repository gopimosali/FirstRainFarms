export interface StorefrontBatch {
  id: string;
  batchCode: string;
  harvestDate: string;
  packedDate: string | null;
  expiryDate: string;
  labReportUrl: string | null;
  available: number;
  status: 'ACTIVE' | 'DEPLETED' | 'EXPIRED' | 'RECALLED';
}

export interface StorefrontVariant {
  id: string;
  sku: string;
  label: string;
  packagingType: 'GLASS_JAR' | 'PET_EXPORT' | 'TIN' | 'POUCH' | 'BOX';
  imageUrl: string | null;
  isTrialSize: boolean;
  mrpPaise: number;
  salePricePaise: number;
  hsnCode: string;
  gstRateBps: number;
  netWeightGrams: number;
  grossWeightGrams: number;
  shippingProfileCode: 'PAN_INDIA_DRY' | 'GLASS_FRAGILE' | 'LOCAL_FRESH';
  isMadeToOrder?: boolean;
  madeToOrderAvailable?: number;
  madeToOrderDispatchDays?: number;
  batches: StorefrontBatch[];
}

export interface ProductJourneyStepOverride {
  label?: string;
  title?: string;
  narrative?: string;
  whyItMatters?: string;
  imageUrl?: string;
  caption?: string;
}

export interface StorefrontProduct {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  descriptionMd: string;
  ingredients: string;
  shelfLifeDays: number;
  minShippableDays: number;
  minShippableDaysIntl: number;
  isExportEligible: boolean;
  restrictedCountryCodes: string[];
  exportHsCode: string | null;
  storageInstructions: string;
  villageOrigin: string;
  stateOrigin: string;
  fssaiLicenseNo: string | null;
  imageUrls: string[];
  journeySteps?: ProductJourneyStepOverride[] | null;
  categorySlug: string;
  categoryName: string;
  vendorName: string;
  vendorVillageStory: string;
  variants: StorefrontVariant[];
}

export interface StorefrontCategory {
  slug: string;
  name: string;
  description: string;
  banner: string;
}

export const CORE_CATEGORIES: StorefrontCategory[] = [
  {
    slug: 'ghee-and-oils',
    name: 'Pure Ghee & Cold-Pressed Oils',
    description: 'Traditional bilona cultured A2 cow ghee and wood-pressed village groundnut & sesame oils.',
    banner: '/brand/banners/category-ghee-oils-spices.webp',
  },
  {
    slug: 'spices-and-masalas',
    name: 'Spices & Masalas',
    description: 'Single-origin sun-dried heirloom turmeric, chillies, and stone-pounded village masalas.',
    banner: '/brand/banners/category-ghee-oils-spices.webp',
  },
  {
    slug: 'pickles-and-homemade',
    name: 'Traditional Pickles & Homemade Foods',
    description: 'Sun-cured Andhra mango avakaya, gongura, and small-batch grandmother recipes in glass jars.',
    banner: '/brand/banners/category-millets-produce-pickles.webp',
  },
  {
    slug: 'grains-and-millets',
    name: 'Grains & Millets',
    description: 'Unpolished rain-fed foxtail, kodo, and little millets harvested directly from village cooperatives.',
    banner: '/brand/banners/category-millets-produce-pickles.webp',
  },
  {
    slug: 'fresh-produce',
    name: 'Fresh Produce',
    description: 'Seasonal farm-picked fruits and vegetables delivered on local scheduled slots only.',
    banner: '/brand/banners/about-us-banner.webp',
  },
];

export const SAMPLE_PRODUCTS: StorefrontProduct[] = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    slug: 'a2-bilona-cultured-cow-ghee',
    title: 'A2 Bilona Cultured Cow Ghee',
    subtitle: 'Hand-churned in earthen pots from free-grazing indigenous Ongole & Gir cows',
    descriptionMd:
      'Slow-simmered over gentle wood-fire heat from whole-curd butter churned at dawn. Rich granular danedar texture, nutty aroma, and packed in eco-safe glass jars or export-grade tins.',
    ingredients: '100% Pure A2 Indigenous Cow Milk Fat (Cultured Curd Bilona Method). Zero preservatives.',
    shelfLifeDays: 270,
    minShippableDays: 20,
    minShippableDaysIntl: 90,
    isExportEligible: true,
    restrictedCountryCodes: ['AU', 'NZ'],
    exportHsCode: '04059020',
    storageInstructions: 'Store in a cool, dry place away from direct sunlight. Always use a clean dry spoon.',
    villageOrigin: 'Tenali, Guntur',
    stateOrigin: 'Andhra Pradesh',
    fssaiLicenseNo: '10126000001001',
    imageUrls: ['/brand/products/a2-cow-ghee.webp', '/brand/banners/category-ghee-oils-spices.webp'],
    categorySlug: 'ghee-and-oils',
    categoryName: 'Pure Ghee & Cold-Pressed Oils',
    vendorName: 'Srinivasa Village Dairy Collective',
    vendorVillageStory:
      'A 14-family dairy collective in Tenali practicing traditional curd-churned bilona ghee with zero cross-bred milk blending.',
    variants: [
      {
        id: '22222222-2222-4222-8222-222222222101',
        sku: 'FRF-GHEE-250G',
        label: '250ml Trial Glass Jar',
        packagingType: 'GLASS_JAR',
        imageUrl: '/brand/products/a2-cow-ghee.webp',
        isTrialSize: true,
        mrpPaise: 62500,
        salePricePaise: 54900,
        hsnCode: '04059020',
        gstRateBps: 1200,
        netWeightGrams: 230,
        grossWeightGrams: 460,
        shippingProfileCode: 'GLASS_FRAGILE',
        batches: [
          {
            id: '33333333-3333-4333-8333-333333333101',
            batchCode: 'FRF-GHE-2612A',
            harvestDate: '2026-12-05',
            packedDate: '2026-12-08',
            expiryDate: '2027-08-31',
            labReportUrl: null,
            available: 38,
            status: 'ACTIVE',
          },
        ],
      },
      {
        id: '22222222-2222-4222-8222-222222222102',
        sku: 'FRF-GHEE-500G',
        label: '500ml Glass Jar',
        packagingType: 'GLASS_JAR',
        imageUrl: '/brand/products/a2-cow-ghee.webp',
        isTrialSize: false,
        mrpPaise: 119900,
        salePricePaise: 99900,
        hsnCode: '04059020',
        gstRateBps: 1200,
        netWeightGrams: 460,
        grossWeightGrams: 780,
        shippingProfileCode: 'GLASS_FRAGILE',
        batches: [
          {
            id: '33333333-3333-4333-8333-333333333102',
            batchCode: 'FRF-GHE-2612B',
            harvestDate: '2026-12-08',
            packedDate: '2026-12-10',
            expiryDate: '2027-09-05',
            labReportUrl: null,
            available: 54,
            status: 'ACTIVE',
          },
        ],
      },
      {
        id: '22222222-2222-4222-8222-222222222103',
        sku: 'FRF-GHEE-500TIN',
        label: '500ml Export Tin (Leak-Proof)',
        packagingType: 'TIN',
        imageUrl: '/brand/products/a2-cow-ghee.webp',
        isTrialSize: false,
        mrpPaise: 124900,
        salePricePaise: 104900,
        hsnCode: '04059020',
        gstRateBps: 1200,
        netWeightGrams: 460,
        grossWeightGrams: 590,
        shippingProfileCode: 'PAN_INDIA_DRY',
        batches: [
          {
            id: '33333333-3333-4333-8333-333333333103',
            batchCode: 'FRF-GHE-2612E',
            harvestDate: '2026-12-10',
            packedDate: '2026-12-12',
            expiryDate: '2027-09-10',
            labReportUrl: null,
            available: 25,
            status: 'ACTIVE',
          },
        ],
      },
    ],
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    slug: 'salem-heirloom-turmeric-powder',
    title: 'Salem Heirloom Turmeric Powder',
    subtitle: 'High-curcumin (5.2%+) sun-dried rhizomes stone-ground in small batches',
    descriptionMd:
      'Grown in mineral-rich red soils around Duggirala and Salem. Boiled gently, sun-dried on woven mats, and cold-milled to preserve essential volatile oils and deep golden pigment.',
    ingredients: '100% Single-Origin Heirloom Turmeric Rhizomes (Curcuma longa). No artificial colour.',
    shelfLifeDays: 365,
    minShippableDays: 30,
    minShippableDaysIntl: 90,
    isExportEligible: true,
    restrictedCountryCodes: [],
    exportHsCode: '09103030',
    storageInstructions: 'Keep sealed in an airtight glass jar away from moisture.',
    villageOrigin: 'Duggirala, Guntur',
    stateOrigin: 'Andhra Pradesh',
    fssaiLicenseNo: '10126000001001',
    imageUrls: ['/brand/products/salem-turmeric.webp', '/brand/banners/category-ghee-oils-spices.webp'],
    categorySlug: 'spices-and-masalas',
    categoryName: 'Spices & Masalas',
    vendorName: 'Srinivasa Village Dairy Collective',
    vendorVillageStory: 'Sun-cured directly on village drying yards by women-led farmer groups.',
    variants: [
      {
        id: '22222222-2222-4222-8222-222222222201',
        sku: 'FRF-TUR-100G',
        label: '100g Trial Pouch',
        packagingType: 'POUCH',
        imageUrl: '/brand/products/salem-turmeric.webp',
        isTrialSize: true,
        mrpPaise: 14900,
        salePricePaise: 12900,
        hsnCode: '09103030',
        gstRateBps: 500,
        netWeightGrams: 100,
        grossWeightGrams: 130,
        shippingProfileCode: 'PAN_INDIA_DRY',
        batches: [
          {
            id: '33333333-3333-4333-8333-333333333201',
            batchCode: 'FRF-TUR-2612A',
            harvestDate: '2026-11-18',
            packedDate: '2026-12-01',
            expiryDate: '2027-11-30',
            labReportUrl: null,
            available: 90,
            status: 'ACTIVE',
          },
        ],
      },
      {
        id: '22222222-2222-4222-8222-222222222202',
        sku: 'FRF-TUR-250G',
        label: '250g Kraft Zip Pouch',
        packagingType: 'POUCH',
        imageUrl: '/brand/products/salem-turmeric.webp',
        isTrialSize: false,
        mrpPaise: 29900,
        salePricePaise: 25900,
        hsnCode: '09103030',
        gstRateBps: 500,
        netWeightGrams: 250,
        grossWeightGrams: 290,
        shippingProfileCode: 'PAN_INDIA_DRY',
        batches: [
          {
            id: '33333333-3333-4333-8333-333333333202',
            batchCode: 'FRF-TUR-2612B',
            harvestDate: '2026-11-22',
            packedDate: '2026-12-04',
            expiryDate: '2027-12-04',
            labReportUrl: null,
            available: 120,
            status: 'ACTIVE',
          },
        ],
      },
    ],
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    slug: 'wood-pressed-groundnut-oil',
    title: 'Wood-Pressed Groundnut Oil',
    subtitle: 'Cold-pressed in Vagai wooden ghani (Marachekku) from rain-fed peanuts',
    descriptionMd:
      'Extracted below 42°C without solvents, bleaching, or refining. Naturally settled for 48 hours and cloth-filtered to retain sweet roasted peanut aroma and heart-healthy antioxidants.',
    ingredients: '100% Unrefined Wood-Pressed Groundnut (Peanut) Oil.',
    shelfLifeDays: 180,
    minShippableDays: 20,
    minShippableDaysIntl: 75,
    isExportEligible: true,
    restrictedCountryCodes: [],
    exportHsCode: '15081000',
    storageInstructions: 'Store in a cool dark cupboard. Natural sedimentation is normal.',
    villageOrigin: 'Anantapur',
    stateOrigin: 'Andhra Pradesh',
    fssaiLicenseNo: '10126000001001',
    imageUrls: ['/brand/products/groundnut-oil.webp', '/brand/banners/category-ghee-oils-spices.webp'],
    categorySlug: 'ghee-and-oils',
    categoryName: 'Pure Ghee & Cold-Pressed Oils',
    vendorName: 'Srinivasa Village Dairy Collective',
    vendorVillageStory: 'Cold-pressed on traditional wooden chekkus powered by slow-turning mills.',
    variants: [
      {
        id: '22222222-2222-4222-8222-222222222301',
        sku: 'FRF-OIL-1L',
        label: '1 Litre Export Food-Grade Tin',
        packagingType: 'TIN',
        imageUrl: '/brand/products/groundnut-oil.webp',
        isTrialSize: false,
        mrpPaise: 44900,
        salePricePaise: 38900,
        hsnCode: '15081000',
        gstRateBps: 500,
        netWeightGrams: 910,
        grossWeightGrams: 1120,
        shippingProfileCode: 'PAN_INDIA_DRY',
        batches: [
          {
            id: '33333333-3333-4333-8333-333333333301',
            batchCode: 'FRF-OIL-2612A',
            harvestDate: '2026-12-02',
            packedDate: '2026-12-06',
            expiryDate: '2027-06-05',
            labReportUrl: null,
            available: 42,
            status: 'ACTIVE',
          },
        ],
      },
    ],
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    slug: 'traditional-avakaya-mango-pickle',
    title: 'Traditional Sun-Cured Avakaya Mango Pickle',
    subtitle: 'Raw Jalalu mangoes cured in wood-pressed sesame oil & Guntur red chilli',
    descriptionMd:
      'Hand-cut raw summer mangoes sun-cured in ceramic jaadis with freshly pounded mustard flour, Guntur chilli, rock salt, and wood-pressed gingelly oil. Zero vinegar or synthetic preservatives.',
    ingredients: 'Raw Mango Pieces, Wood-Pressed Sesame Oil, Guntur Red Chilli Powder, Mustard Flour, Rock Salt, Fenugreek, Garlic.',
    shelfLifeDays: 240,
    minShippableDays: 20,
    minShippableDaysIntl: 80,
    isExportEligible: true,
    restrictedCountryCodes: ['AU', 'NZ'],
    exportHsCode: '20019000',
    storageInstructions: 'Keep oil layer above mango pieces. Use a completely dry spoon.',
    villageOrigin: 'Nuzvid, Krishna',
    stateOrigin: 'Andhra Pradesh',
    fssaiLicenseNo: '10126000001001',
    imageUrls: ['/brand/products/avakaya-pickle.webp', '/brand/banners/category-millets-produce-pickles.webp'],
    categorySlug: 'pickles-and-homemade',
    categoryName: 'Traditional Pickles & Homemade Foods',
    vendorName: 'Srinivasa Village Dairy Collective',
    vendorVillageStory: 'Prepared in summer batches by village homemakers using heirloom ceramic jaadis.',
    variants: [
      {
        id: '22222222-2222-4222-8222-222222222401',
        sku: 'FRF-PKL-300G',
        label: '300g Glass Jar',
        packagingType: 'GLASS_JAR',
        imageUrl: '/brand/products/avakaya-pickle.webp',
        isTrialSize: false,
        mrpPaise: 34900,
        salePricePaise: 29900,
        hsnCode: '20019000',
        gstRateBps: 1200,
        netWeightGrams: 300,
        grossWeightGrams: 540,
        shippingProfileCode: 'GLASS_FRAGILE',
        batches: [
          {
            id: '33333333-3333-4333-8333-333333333401',
            batchCode: 'FRF-PKL-2611A',
            harvestDate: '2026-11-10',
            packedDate: '2026-11-18',
            expiryDate: '2027-07-15',
            labReportUrl: null,
            available: 30,
            status: 'ACTIVE',
          },
        ],
      },
    ],
  },
  {
    id: '11111111-1111-4111-8111-111111111105',
    slug: 'unpolished-foxtail-millets',
    title: 'Unpolished Foxtail Millets (Korralu)',
    subtitle: 'Rain-fed dryland harvest retaining the nutrient-rich outer bran layer',
    descriptionMd:
      'Cultivated without chemical fertilizers in rain-fed Rayalaseema fields. Gently dehusked while preserving natural fibre, iron, and low-glycemic complex carbohydrates.',
    ingredients: '100% Unpolished Foxtail Millet (Setaria italica).',
    shelfLifeDays: 240,
    minShippableDays: 25,
    minShippableDaysIntl: 90,
    isExportEligible: true,
    restrictedCountryCodes: ['AU', 'NZ'],
    exportHsCode: '10082920',
    storageInstructions: 'Transfer to an airtight container; dry-roast lightly for longer pantry life.',
    villageOrigin: 'Kurnool',
    stateOrigin: 'Andhra Pradesh',
    fssaiLicenseNo: '10126000001001',
    imageUrls: ['/brand/products/foxtail-millets.webp', '/brand/banners/category-millets-produce-pickles.webp'],
    categorySlug: 'grains-and-millets',
    categoryName: 'Grains & Millets',
    vendorName: 'Srinivasa Village Dairy Collective',
    vendorVillageStory: 'Direct partnership with dryland millet farmers preserving indigenous seed varieties.',
    variants: [
      {
        id: '22222222-2222-4222-8222-222222222501',
        sku: 'FRF-MIL-500G',
        label: '500g Kraft Pouch',
        packagingType: 'POUCH',
        imageUrl: '/brand/products/foxtail-millets.webp',
        isTrialSize: false,
        mrpPaise: 17900,
        salePricePaise: 14900,
        hsnCode: '10082920',
        gstRateBps: 0,
        netWeightGrams: 500,
        grossWeightGrams: 540,
        shippingProfileCode: 'PAN_INDIA_DRY',
        batches: [
          {
            id: '33333333-3333-4333-8333-333333333501',
            batchCode: 'FRF-MIL-2612A',
            harvestDate: '2026-11-28',
            packedDate: '2026-12-05',
            expiryDate: '2027-08-05',
            labReportUrl: null,
            available: 75,
            status: 'ACTIVE',
          },
        ],
      },
    ],
  },
];
