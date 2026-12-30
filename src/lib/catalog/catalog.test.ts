import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeCategoryProductCounts,
  filterActiveNavigableCategories,
  formatHierarchicalCategoryOptions,
  resolveCategoryTreeIds,
  validateCategoryParentAssignment,
  type CategoryRecordLike,
} from './categories';
import {
  computeCatalogFacets,
  filterCatalogProducts,
  getAllApprovedProducts,
  getBatchTraceabilityByCode,
  sortProductsByAvailabilityAndFeatured,
} from './queries';
import type { StorefrontProduct } from './types';
import { buildCommerceCatalogXml } from '@/lib/feeds/catalog-xml';

const TEST_PRODUCTS: StorefrontProduct[] = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    slug: 'farm-fresh-drumsticks',
    title: 'Farm-Fresh Drumsticks',
    subtitle: 'Hand-picked morning harvest from village farms',
    descriptionMd: 'Tender green drumsticks harvested at dawn and packed in breathable kraft sleeves.',
    ingredients: '100% Fresh Village Drumsticks',
    shelfLifeDays: 7,
    minShippableDays: 2,
    minShippableDaysIntl: 0,
    isExportEligible: false,
    restrictedCountryCodes: [],
    exportHsCode: null,
    storageInstructions: 'Keep refrigerated in a perforated pouch.',
    villageOrigin: 'Tenali, Guntur',
    stateOrigin: 'Andhra Pradesh',
    fssaiLicenseNo: '10126000001001',
    imageUrls: ['https://cdn.firstrainfarms.com/products/drumsticks-hero.webp'],
    isSeasonal: false,
    seasonLabel: null,
    seasonStartsOn: null,
    seasonEndsOn: null,
    estimatedDispatchDate: null,
    categorySlug: 'fresh-produce',
    categoryName: 'Fresh Produce',
    vendorName: 'Village Farmers Collective',
    vendorVillageStory: 'Direct morning harvest from village growers.',
    variants: [
      {
        id: '22222222-2222-4222-8222-222222222101',
        sku: 'FRF-DRUMST-500G',
        label: '500g Kraft Pack',
        packagingType: 'POUCH',
        imageUrl: 'https://cdn.firstrainfarms.com/products/drumsticks-hero.webp',
        isTrialSize: true,
        mrpPaise: 9900,
        salePricePaise: 7900,
        hsnCode: '07099990',
        gstRateBps: 0,
        netWeightGrams: 500,
        grossWeightGrams: 550,
        shippingProfileCode: 'LOCAL_FRESH',
        batches: [
          {
            id: '33333333-3333-4333-8333-333333333101',
            batchCode: 'FRF-DRM-2612A',
            harvestDate: '2026-12-20',
            packedDate: '2026-12-21',
            expiryDate: '2026-12-28',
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
    slug: 'sun-dried-turmeric',
    title: 'Sun-Dried Village Turmeric',
    subtitle: 'Stone-ground single-origin turmeric in export-safe tin',
    descriptionMd: 'Single-origin turmeric slow-cured in village courtyards.',
    ingredients: '100% Pure Turmeric',
    shelfLifeDays: 365,
    minShippableDays: 30,
    minShippableDaysIntl: 90,
    isExportEligible: true,
    restrictedCountryCodes: [],
    exportHsCode: '09103030',
    storageInstructions: 'Store in a cool, dry place.',
    villageOrigin: 'Duggirala, Guntur',
    stateOrigin: 'Andhra Pradesh',
    fssaiLicenseNo: '10126000001001',
    imageUrls: ['https://cdn.firstrainfarms.com/banners/category-ghee-oils-spices.webp'],
    isSeasonal: false,
    seasonLabel: null,
    seasonStartsOn: null,
    seasonEndsOn: null,
    estimatedDispatchDate: null,
    categorySlug: 'spices-and-masalas',
    categoryName: 'Spices & Masalas',
    vendorName: 'Village Spice Collective',
    vendorVillageStory: 'Traditional turmeric growers.',
    variants: [
      {
        id: '22222222-2222-4222-8222-222222222102',
        sku: 'FRF-TURM-500G',
        label: '500g Export Tin',
        packagingType: 'TIN',
        imageUrl: 'https://cdn.firstrainfarms.com/banners/category-ghee-oils-spices.webp',
        isTrialSize: false,
        mrpPaise: 45000,
        salePricePaise: 39900,
        hsnCode: '09103030',
        gstRateBps: 500,
        netWeightGrams: 500,
        grossWeightGrams: 620,
        shippingProfileCode: 'PAN_INDIA_DRY',
        batches: [
          {
            id: '33333333-3333-4333-8333-333333333102',
            batchCode: 'FRF-TRM-2612A',
            harvestDate: '2026-11-10',
            packedDate: '2026-11-15',
            expiryDate: '2027-11-10',
            labReportUrl: null,
            available: 40,
            status: 'ACTIVE',
          },
        ],
      },
    ],
  },
];

describe('Catalog Queries, Filtering & Social Commerce Feeds', () => {
  beforeEach(() => {
    vi.stubEnv('DATABASE_URL', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('filters products by category_slug, is_trial_size, packaging_type, and sort order', () => {
    const trialOnly = filterCatalogProducts(TEST_PRODUCTS, { is_trial_size: true });
    expect(trialOnly).toHaveLength(1);
    expect(trialOnly[0]?.slug).toBe('farm-fresh-drumsticks');

    const tinOnly = filterCatalogProducts(TEST_PRODUCTS, { packaging_type: 'TIN' });
    expect(tinOnly).toHaveLength(1);
    expect(tinOnly[0]?.slug).toBe('sun-dried-turmeric');

    const sortedDesc = filterCatalogProducts(TEST_PRODUCTS, { sort_by: 'price_desc' });
    expect(sortedDesc.map((p) => p.slug)).toEqual(['sun-dried-turmeric', 'farm-fresh-drumsticks']);

    const outOfSeasonMango: StorefrontProduct = {
      ...TEST_PRODUCTS[0]!,
      id: '11111111-1111-4111-8111-111111111103',
      slug: 'banganapalle-mangoes',
      title: 'Banganapalle Mangoes',
      isSeasonal: true,
      seasonLabel: 'Summer Harvest · Apr – Jun',
      seasonStartsOn: '2099-04-15',
      seasonEndsOn: '2099-06-20',
      estimatedDispatchDate: '2099-04-18',
    };
    const inStockOnly = filterCatalogProducts([...TEST_PRODUCTS, outOfSeasonMango], {
      in_stock_only: true,
    });
    expect(inStockOnly.map((p) => p.slug)).not.toContain('banganapalle-mangoes');

    // Orderable-now products must always appear before future/upcoming seasonal orders
    // in default "featured" order, even when the upcoming item sorts earlier alphabetically.
    const defaultOrdered = filterCatalogProducts([outOfSeasonMango, ...TEST_PRODUCTS], {
      sort_by: 'featured',
    });
    expect(defaultOrdered.map((p) => p.slug)).toEqual([
      'farm-fresh-drumsticks',
      'sun-dried-turmeric',
      'banganapalle-mangoes',
    ]);

    // Out-of-stock products appear after upcoming seasonal orders
    const soldOutProduct: StorefrontProduct = {
      ...TEST_PRODUCTS[1]!,
      id: '11111111-1111-4111-8111-111111111104',
      slug: 'aardvark-sold-out',
      title: 'Aardvark Sold Out',
      variants: [
        {
          ...TEST_PRODUCTS[1]!.variants[0]!,
          batches: [],
        },
      ],
    };
    const ranked = sortProductsByAvailabilityAndFeatured([
      soldOutProduct,
      outOfSeasonMango,
      TEST_PRODUCTS[0]!,
    ]);
    expect(ranked.map((p) => p.slug)).toEqual([
      'farm-fresh-drumsticks',
      'banganapalle-mangoes',
      'aardvark-sold-out',
    ]);

    // Dynamic catalog facets match only the active catalog's packaging, price, and flags
    const facets = computeCatalogFacets([TEST_PRODUCTS[0]!]);
    expect(facets).toEqual({
      packagingTypes: ['POUCH'],
      maxPriceRupees: 79,
      hasTrialPacks: true,
      hasExportProducts: false,
      hasLocalFreshProducts: true,
    });
  });

  it('does not serve hardcoded sample products when DATABASE_URL is unset', async () => {
    expect(await getAllApprovedProducts()).toEqual([]);
    expect(await getBatchTraceabilityByCode('FRF-DRM-2612A')).toBeNull();
  });

  it('generates valid Meta/Google Shopping RSS XML with variant_sku snake_case links', async () => {
    const xml = await buildCommerceCatalogXml('Test Feed', TEST_PRODUCTS);
    expect(xml).toContain('<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">');
    expect(xml).toContain('variant_sku=FRF-DRUMST-500G');
    expect(xml).toContain('variant_sku=FRF-TURM-500G');
    expect(xml).toContain('<g:brand>First Rain Farms</g:brand>');
    expect(xml).toContain('<g:availability>in stock</g:availability>');
  });

  it('supports 2-level subcategories: parent filtering, count rollup, hidden parents, and depth guards', () => {
    const categories: CategoryRecordLike[] = [
      { id: 'cat-fresh', slug: 'fresh-produce', name: 'Fresh Produce', parentId: null, sortOrder: 1, isActive: true },
      { id: 'cat-drum', slug: 'drumsticks', name: 'Drumsticks', parentId: 'cat-fresh', sortOrder: 2, isActive: true },
      { id: 'cat-hidden-sub', slug: 'old-greens', name: 'Old Greens', parentId: 'cat-fresh', sortOrder: 3, isActive: false },
      { id: 'cat-hidden-parent', slug: 'archived-aisle', name: 'Archived Aisle', parentId: null, sortOrder: 4, isActive: false },
      { id: 'cat-orphan-child', slug: 'orphan-item', name: 'Orphan Item', parentId: 'cat-hidden-parent', sortOrder: 1, isActive: true },
    ];

    // 1. Hiding a parent hides its active subcategory from storefront navigation
    const navigable = filterActiveNavigableCategories(categories);
    expect(navigable.map((c) => c.slug)).toEqual(['fresh-produce', 'drumsticks']);

    // 2. Parent resolution includes active children only
    expect(resolveCategoryTreeIds(categories, 'fresh-produce', 'slug', { activeOnly: true })).toEqual([
      'cat-fresh',
      'cat-drum',
    ]);
    expect(resolveCategoryTreeIds(categories, 'drumsticks', 'slug', { activeOnly: true })).toEqual([
      'cat-drum',
    ]);

    // 3. Product filtering by parent matches subcategory products & counts roll up cleanly
    const subProduct: StorefrontProduct = {
      ...TEST_PRODUCTS[0]!,
      categorySlug: 'drumsticks',
      categoryName: 'Drumsticks',
      parentCategorySlug: 'fresh-produce',
      parentCategoryName: 'Fresh Produce',
    };
    expect(filterCatalogProducts([subProduct, TEST_PRODUCTS[1]!], { category_slug: 'fresh-produce' })).toHaveLength(1);
    expect(filterCatalogProducts([subProduct, TEST_PRODUCTS[1]!], { category_slug: 'drumsticks' })).toHaveLength(1);
    expect(computeCategoryProductCounts([subProduct, TEST_PRODUCTS[1]!])).toEqual({
      drumsticks: 1,
      'fresh-produce': 1,
      'spices-and-masalas': 1,
    });

    // 4. Hierarchical select formatting + preserveId for editing hidden categories
    expect(
      formatHierarchicalCategoryOptions(categories, { activeOnly: true, preserveId: 'cat-hidden-sub' }),
    ).toEqual([
      { id: 'cat-fresh', name: 'Fresh Produce' },
      { id: 'cat-drum', name: 'Fresh Produce › Drumsticks' },
      { id: 'cat-hidden-sub', name: 'Fresh Produce › Old Greens (Hidden)' },
    ]);

    // 5. Strict 2-level hierarchy & reserved/duplicate slug validation
    expect(
      validateCategoryParentAssignment({ parentId: null, slug: 'all', allCategories: categories }),
    ).toMatchObject({ ok: false, code: 'RESERVED_CATEGORY_SLUG' });
    expect(
      validateCategoryParentAssignment({ parentId: null, slug: 'drumsticks', allCategories: categories }),
    ).toMatchObject({ ok: false, code: 'DUPLICATE_CATEGORY_SLUG' });
    expect(
      validateCategoryParentAssignment({ categoryId: 'cat-fresh', parentId: 'cat-fresh', slug: 'fresh-produce', allCategories: categories }),
    ).toMatchObject({ ok: false, code: 'CATEGORY_SELF_PARENT' });
    expect(
      validateCategoryParentAssignment({ parentId: 'cat-drum', slug: 'ambaripet-drumsticks', allCategories: categories }),
    ).toMatchObject({ ok: false, code: 'SUBCATEGORY_MAX_DEPTH' });
    expect(
      validateCategoryParentAssignment({ categoryId: 'cat-fresh', parentId: 'cat-hidden-parent', slug: 'fresh-produce', allCategories: categories }),
    ).toMatchObject({ ok: false, code: 'CATEGORY_HAS_CHILDREN' });
    expect(
      validateCategoryParentAssignment({ parentId: 'cat-fresh', slug: 'leafy-greens', allCategories: categories }),
    ).toEqual({ ok: true });
  });
});
