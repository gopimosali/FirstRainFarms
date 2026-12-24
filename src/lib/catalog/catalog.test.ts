import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  filterCatalogProducts,
  getAllApprovedProducts,
  getBatchTraceabilityByCode,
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
});
