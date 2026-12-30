import { and, asc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';
import { getDb, schema } from '@/lib/db';
import { isProdRuntime } from '@/lib/env';
import { remainingMadeToOrderCapacity } from '@/lib/checkout/made-to-order-rules';
import { getPlatformComplianceSettingsUncached } from '@/lib/settings/storefront-settings';
import { getProductRatingSummaryMap } from '@/lib/reviews/queries';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';
import { resolveProductFssaiLicenseNo } from '@/lib/vendors/fssai';
import {
  filterActiveNavigableCategories,
  resolveCategoryTreeIds,
} from './categories';
import { evaluateSeasonalWindow, isProductOrderableBySeason } from './seasonal';
import {
  type StorefrontBatch,
  type StorefrontProduct,
  type StorefrontVariant,
} from './types';

export interface CatalogFilterInput {
  category_slug?: string | null;
  search_query?: string;
  min_price?: number | null; // rupees in URL, converted to paise internally
  max_price?: number | null;
  is_trial_size?: boolean;
  shipping_type?: 'pan_india' | 'local_fresh' | 'intl_export' | null;
  packaging_type?: 'GLASS_JAR' | 'PET_EXPORT' | 'TIN' | 'POUCH' | 'BOX' | null;
  in_stock_only?: boolean;
  sort_by?: 'featured' | 'price_asc' | 'price_desc' | 'newest';
}

// Common Indian food spelling synonyms for tolerant catalog search
const SEARCH_SYNONYMS: Record<string, string> = {
  haldi: 'turmeric',
  ghi: 'ghee',
  tuppa: 'ghee',
  neyyi: 'ghee',
  korralu: 'foxtail',
  achaar: 'pickle',
  achar: 'pickle',
  pachadi: 'pickle',
  peanut: 'groundnut',
};

function expandSearchQuery(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  return trimmed
    .split(/\s+/)
    .map((tok) => SEARCH_SYNONYMS[tok] ?? tok)
    .join(' ');
}

function hasDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('postgres'));
}

async function fetchProductsFromDbRaw(options?: {
  searchQuery?: string;
  categorySlug?: string | null;
}): Promise<StorefrontProduct[]> {
  const db = getDb();
  // F4: Always derive todayIso in Asia/Kolkata (IST)
  const todayIst = getTodayIstIso();

  const whereClauses = [
    eq(schema.products.approvalStatus, 'APPROVED'),
    isNull(schema.products.deletedAt),
    eq(schema.vendors.status, 'ACTIVE'),
  ];

  const allCategories = await db
    .select({
      id: schema.categories.id,
      slug: schema.categories.slug,
      name: schema.categories.name,
      parentId: schema.categories.parentId,
      sortOrder: schema.categories.sortOrder,
      isActive: schema.categories.isActive,
    })
    .from(schema.categories);
  const categoryById = new Map(allCategories.map((c) => [c.id, c]));

  if (options?.categorySlug && options.categorySlug !== 'all') {
    const matchingCategoryIds = resolveCategoryTreeIds(
      allCategories,
      options.categorySlug,
      'slug',
      { activeOnly: true },
    );
    if (matchingCategoryIds.length === 0) return [];
    whereClauses.push(inArray(schema.products.categoryId, matchingCategoryIds));
  }

  if (options?.searchQuery && options.searchQuery.trim().length > 0) {
    const expanded = expandSearchQuery(options.searchQuery);
    // F5: Push search into PostgreSQL using tsvector + extensions.similarity (pg_trgm)
    whereClauses.push(
      sql`(
        ${schema.products.searchVector} @@ websearch_to_tsquery('english', ${expanded})
        OR extensions.similarity(${schema.products.title}, ${expanded}) > 0.22
        OR ${schema.products.title} ILIKE ${'%' + expanded + '%'}
        OR ${schema.products.villageOrigin} ILIKE ${'%' + expanded + '%'}
      )`,
    );
  }

  const [rows, platformCompliance] = await Promise.all([
    db
      .select({
        product: schema.products,
        category: schema.categories,
        vendor: schema.vendors,
      })
      .from(schema.products)
      .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
      .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
      .where(and(...whereClauses))
      .orderBy(asc(schema.products.title)),
    getPlatformComplianceSettingsUncached(),
  ]);

  if (rows.length === 0) return [];

  // F5: Scope variant & batch queries strictly to the matched approved product IDs
  const productIds = rows.map((r) => r.product.id);
  const minShippableByProduct = new Map<string, number>(
    rows.map((r) => [r.product.id, r.product.minShippableDays]),
  );

  const [variantRows, ratingSummaryMap] = await Promise.all([
    db
      .select({
        variant: schema.productVariants,
        profile: schema.shippingProfiles,
      })
      .from(schema.productVariants)
      .innerJoin(
        schema.shippingProfiles,
        eq(schema.productVariants.shippingProfileId, schema.shippingProfiles.id),
      )
      .where(
        and(
          eq(schema.productVariants.isActive, true),
          inArray(schema.productVariants.productId, productIds),
        ),
      ),
    getProductRatingSummaryMap(productIds),
  ]);

  if (variantRows.length === 0) return [];

  const variantIds = variantRows.map((v) => v.variant.id);
  const productIdByVariant = new Map(variantRows.map((v) => [v.variant.id, v.variant.productId]));

  // F3: Only load ACTIVE batches with positive stock AND expiry > todayIst
  const batchRows = await db
    .select()
    .from(schema.productBatches)
    .where(
      and(
        eq(schema.productBatches.status, 'ACTIVE'),
        inArray(schema.productBatches.variantId, variantIds),
        gt(schema.productBatches.expiryDate, todayIst),
        sql`(on_hand - reserved) > 0`,
      ),
    )
    .orderBy(asc(schema.productBatches.expiryDate));

  const batchesByVariant = new Map<string, StorefrontBatch[]>();
  for (const b of batchRows) {
    const productId = productIdByVariant.get(b.variantId);
    const minDays = productId ? (minShippableByProduct.get(productId) ?? 15) : 15;
    // F3: Match FEFO checkout rule — exclude batches expiring within minShippableDays
    const minExpiryIso = addDaysIso(todayIst, minDays);
    if (b.expiryDate <= minExpiryIso) continue;

    const list = batchesByVariant.get(b.variantId) ?? [];
    list.push({
      id: b.id,
      batchCode: b.batchCode,
      harvestDate: b.harvestDate,
      packedDate: b.packedDate,
      expiryDate: b.expiryDate,
      labReportUrl: b.labReportUrl,
      available: b.onHand - b.reserved,
      status: b.status as StorefrontBatch['status'],
    });
    batchesByVariant.set(b.variantId, list);
  }

  const variantsByProduct = new Map<string, StorefrontVariant[]>();
  for (const { variant, profile } of variantRows) {
    const list = variantsByProduct.get(variant.productId) ?? [];
    list.push({
      id: variant.id,
      sku: variant.sku,
      label: variant.label,
      packagingType: variant.packagingType as StorefrontVariant['packagingType'],
      imageUrl: variant.imageUrl,
      isTrialSize: variant.isTrialSize,
      mrpPaise: variant.mrpPaise,
      salePricePaise: variant.salePricePaise,
      hsnCode: variant.hsnCode,
      gstRateBps: variant.gstRateBps,
      netWeightGrams: variant.netWeightGrams,
      grossWeightGrams: variant.grossWeightGrams,
      shippingProfileCode: profile.code as StorefrontVariant['shippingProfileCode'],
      isMadeToOrder: variant.isMadeToOrder,
      madeToOrderAvailable: 0,
      madeToOrderDispatchDays: variant.madeToOrderDispatchDays,
      batches: variant.isMadeToOrder ? [] : batchesByVariant.get(variant.id) ?? [],
    });
    variantsByProduct.set(variant.productId, list);
  }

  // F6: Exclude products with zero active variants so price math never produces Infinity
  return rows
    .map(({ product, category, vendor }) => {
      const parentCat = category.parentId ? categoryById.get(category.parentId) : undefined;
      return {
        id: product.id,
        slug: product.slug,
        title: product.title,
        subtitle: product.subtitle ?? '',
        descriptionMd: product.descriptionMd,
        ingredients: product.ingredients,
        shelfLifeDays: product.shelfLifeDays,
        minShippableDays: product.minShippableDays,
        minShippableDaysIntl: product.minShippableDaysIntl,
        isExportEligible: product.isExportEligible,
        restrictedCountryCodes: product.restrictedCountryCodes ?? [],
        exportHsCode: product.exportHsCode,
        storageInstructions: product.storageInstructions ?? '',
        villageOrigin: product.villageOrigin,
        stateOrigin: product.stateOrigin,
        fssaiLicenseNo: resolveProductFssaiLicenseNo({
          productFssaiLicenseNo: product.fssaiLicenseNo,
          platformFssaiLicenseNo: platformCompliance.fssai_license_no,
          vendorFssaiLicenseNo: vendor.fssaiLicenseNo,
        }),
        imageUrls: product.imageUrlsJson ?? [],
        journeySteps: product.journeyStepsJson ?? null,
        isSeasonal: product.isSeasonal,
        seasonLabel: product.seasonLabel ?? null,
        seasonStartsOn: product.seasonStartsOn ?? null,
        seasonEndsOn: product.seasonEndsOn ?? null,
        estimatedDispatchDate: product.estimatedDispatchDate ?? null,
        categorySlug: category.slug,
        categoryName: category.name,
        parentCategorySlug: parentCat?.slug ?? null,
        parentCategoryName: parentCat?.name ?? null,
        vendorId: vendor.id,
        vendorName: vendor.businessName,
        vendorVillageStory: vendor.originStoryMd ?? '',
        ratingSummary: ratingSummaryMap.get(product.id),
        variants: variantsByProduct.get(product.id) ?? [],
      };
    })
    .filter((p) => p.variants.length > 0);
}

async function refreshMadeToOrderAvailability(
  products: StorefrontProduct[],
): Promise<StorefrontProduct[]> {
  const variantIds = products.flatMap((product) =>
    product.variants.filter((variant) => variant.isMadeToOrder).map((variant) => variant.id),
  );
  if (variantIds.length === 0 || !hasDatabaseConfigured()) return products;

  const windows = await getDb()
    .select({
      variantId: schema.madeToOrderWindows.variantId,
      capacity: schema.madeToOrderWindows.capacity,
      reserved: schema.madeToOrderWindows.reserved,
      committed: schema.madeToOrderWindows.committed,
    })
    .from(schema.madeToOrderWindows)
    .where(
      and(
        inArray(schema.madeToOrderWindows.variantId, variantIds),
        eq(schema.madeToOrderWindows.status, 'OPEN'),
      ),
    );
  const availableByVariant = new Map(
    windows.map((window) => [
      window.variantId,
      remainingMadeToOrderCapacity(window),
    ]),
  );

  return products.map((product) => ({
    ...product,
    variants: product.variants.map((variant) =>
      variant.isMadeToOrder
        ? { ...variant, madeToOrderAvailable: availableByVariant.get(variant.id) ?? 0 }
        : variant,
    ),
  }));
}

const getCachedAllApprovedProducts = unstable_cache(
  async () => fetchProductsFromDbRaw(),
  ['catalog-approved-products'],
  { revalidate: 120, tags: ['catalog', 'reviews'] },
);

export interface CatalogFacets {
  packagingTypes: Array<StorefrontVariant['packagingType']>;
  maxPriceRupees: number;
  hasTrialPacks: boolean;
  hasExportProducts: boolean;
  hasLocalFreshProducts: boolean;
}

function getProductTotalAvailableStock(product: StorefrontProduct): number {
  return product.variants.reduce(
    (sum, v) =>
      sum +
      (v.isMadeToOrder
        ? (v.madeToOrderAvailable ?? 0)
        : v.batches.reduce((bs, b) => bs + b.available, 0)),
    0,
  );
}

/**
 * Computes availability priority tier for default ("featured") catalog ordering:
 * - 0: Orderable right now (in season / year-round AND has positive stock/capacity)
 * - 1: Future / upcoming seasonal harvest (e.g. "Opens Apr 1")
 * - 2: Currently out of stock or off-season
 */
export function getProductAvailabilitySortRank(
  product: StorefrontProduct,
  todayIst?: string,
): 0 | 1 | 2 {
  const seasonal = evaluateSeasonalWindow(product, todayIst);
  if (seasonal.isOrderable && getProductTotalAvailableStock(product) > 0) {
    return 0;
  }
  if (!seasonal.isOrderable && seasonal.status === 'UPCOMING') {
    return 1;
  }
  return 2;
}

/**
 * Sorts products so orderable-now items always appear before future/upcoming seasonal
 * items and out-of-stock items, preserving deterministic alphabetical order within each tier.
 */
export function sortProductsByAvailabilityAndFeatured(
  products: ReadonlyArray<StorefrontProduct>,
  todayIst?: string,
): StorefrontProduct[] {
  return [...products].sort((a, b) => {
    const rankDiff =
      getProductAvailabilitySortRank(a, todayIst) -
      getProductAvailabilitySortRank(b, todayIst);
    if (rankDiff !== 0) return rankDiff;
    return a.title.localeCompare(b.title);
  });
}

export function computeCatalogFacets(
  products: ReadonlyArray<StorefrontProduct>,
): CatalogFacets {
  const packagingSet = new Set<StorefrontVariant['packagingType']>();
  let maxPricePaise = 0;
  let hasTrialPacks = false;
  let hasExportProducts = false;
  let hasLocalFreshProducts = false;

  for (const p of products) {
    if (p.isExportEligible) hasExportProducts = true;
    for (const v of p.variants) {
      packagingSet.add(v.packagingType);
      if (v.salePricePaise > maxPricePaise) maxPricePaise = v.salePricePaise;
      if (v.isTrialSize) hasTrialPacks = true;
      if (v.shippingProfileCode === 'LOCAL_FRESH') hasLocalFreshProducts = true;
    }
  }

  return {
    packagingTypes: Array.from(packagingSet),
    maxPriceRupees: Math.ceil(maxPricePaise / 100),
    hasTrialPacks,
    hasExportProducts,
    hasLocalFreshProducts,
  };
}

export async function getAllApprovedProducts(): Promise<StorefrontProduct[]> {
  if (!hasDatabaseConfigured()) {
    if (isProdRuntime()) throw new Error('CATALOG_DATABASE_UNCONFIGURED');
    return [];
  }
  try {
    const hydrated = await refreshMadeToOrderAvailability(await getCachedAllApprovedProducts());
    return sortProductsByAvailabilityAndFeatured(hydrated);
  } catch (err) {
    if (isProdRuntime()) throw err;
    return [];
  }
}

export function filterCatalogProducts(
  base: StorefrontProduct[],
  filters: CatalogFilterInput,
  options?: { filterSearchInMemory?: boolean },
): StorefrontProduct[] {
  let list = base.filter((p) => {
    if (p.variants.length === 0) return false;
    if (
      filters.category_slug &&
      filters.category_slug !== 'all' &&
      p.categorySlug !== filters.category_slug &&
      p.parentCategorySlug !== filters.category_slug
    ) {
      return false;
    }
    if (filters.search_query && filters.search_query.trim().length > 0 && options?.filterSearchInMemory) {
      const q = expandSearchQuery(filters.search_query);
      const hay = `${p.title} ${p.subtitle} ${p.ingredients} ${p.villageOrigin} ${p.categoryName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.shipping_type === 'intl_export' && !p.isExportEligible) {
      return false;
    }
    if (
      filters.shipping_type === 'local_fresh' &&
      !p.variants.some((v) => v.shippingProfileCode === 'LOCAL_FRESH')
    ) {
      return false;
    }
    if (filters.is_trial_size && !p.variants.some((v) => v.isTrialSize)) {
      return false;
    }
    if (
      filters.packaging_type &&
      !p.variants.some((v) => v.packagingType === filters.packaging_type)
    ) {
      return false;
    }
    if (filters.in_stock_only) {
      if (!isProductOrderableBySeason(p)) return false;
      const totalStock = p.variants.reduce(
        (sum, v) =>
          sum +
          (v.isMadeToOrder
            ? (v.madeToOrderAvailable ?? 0)
            : v.batches.reduce((bs, b) => bs + b.available, 0)),
        0,
      );
      if (totalStock <= 0) return false;
    }

    const lowestPricePaise = Math.min(...p.variants.map((v) => v.salePricePaise));
    if (typeof filters.min_price === 'number' && lowestPricePaise < filters.min_price * 100) {
      return false;
    }
    if (typeof filters.max_price === 'number' && lowestPricePaise > filters.max_price * 100) {
      return false;
    }

    return true;
  });

  if (filters.sort_by === 'price_asc') {
    list = [...list].sort(
      (a, b) =>
        Math.min(...a.variants.map((v) => v.salePricePaise)) -
        Math.min(...b.variants.map((v) => v.salePricePaise)),
    );
  } else if (filters.sort_by === 'price_desc') {
    list = [...list].sort(
      (a, b) =>
        Math.min(...b.variants.map((v) => v.salePricePaise)) -
        Math.min(...a.variants.map((v) => v.salePricePaise)),
    );
  } else if (!filters.sort_by || filters.sort_by === 'featured') {
    list = sortProductsByAvailabilityAndFeatured(list);
  }

  return list;
}

export async function queryCatalogProducts(
  filters: CatalogFilterInput,
): Promise<StorefrontProduct[]> {
  let base: StorefrontProduct[];
  if (hasDatabaseConfigured() && (filters.search_query?.trim() || (filters.category_slug && filters.category_slug !== 'all'))) {
    try {
      base = await fetchProductsFromDbRaw({
        searchQuery: filters.search_query,
        categorySlug: filters.category_slug,
      });
    } catch (err) {
      if (isProdRuntime()) throw err;
      base = [];
    }
  } else {
    base = await getAllApprovedProducts();
  }
  if (hasDatabaseConfigured() && (filters.search_query?.trim() || (filters.category_slug && filters.category_slug !== 'all'))) {
    base = await refreshMadeToOrderAvailability(base);
  }

  return filterCatalogProducts(base, filters, {
    filterSearchInMemory: !hasDatabaseConfigured(),
  });
}

export async function getProductBySlug(slug: string): Promise<StorefrontProduct | null> {
  const all = await getAllApprovedProducts();
  return all.find((p) => p.slug === slug) ?? null;
}

export async function getBatchTraceabilityByCode(batchCode: string): Promise<{
  product: StorefrontProduct;
  variant: StorefrontVariant;
  batch: StorefrontBatch;
} | null> {
  const code = batchCode.trim().toUpperCase();

  if (!hasDatabaseConfigured()) {
    return null;
  }

  const db = getDb();
  const [row] = await db
    .select({
      batch: schema.productBatches,
      slug: schema.products.slug,
      variantId: schema.productVariants.id,
    })
    .from(schema.productBatches)
    .innerJoin(
      schema.productVariants,
      eq(schema.productBatches.variantId, schema.productVariants.id),
    )
    .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
    .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
    .where(
      and(
        eq(schema.productBatches.batchCode, code),
        eq(schema.products.approvalStatus, 'APPROVED'),
        isNull(schema.products.deletedAt),
        eq(schema.vendors.status, 'ACTIVE'),
      ),
    )
    .limit(1);
  if (!row) return null;

  const product = await getProductBySlug(row.slug);
  const variant = product?.variants.find((candidate) => candidate.id === row.variantId);
  if (!product || !variant) return null;

  return {
    product,
    variant,
    batch: {
      id: row.batch.id,
      batchCode: row.batch.batchCode,
      harvestDate: row.batch.harvestDate,
      packedDate: row.batch.packedDate,
      expiryDate: row.batch.expiryDate,
      labReportUrl: row.batch.labReportUrl,
      available: Math.max(0, row.batch.onHand - row.batch.reserved),
      status: row.batch.status as StorefrontBatch['status'],
    },
  };
}

export interface LiveStorefrontCategory {
  id: string;
  slug: string;
  name: string;
  parentId: string | null;
  parentSlug: string | null;
  parentName: string | null;
  sortOrder: number;
  description: string;
  banner: string;
}

const getCachedActiveCategories = unstable_cache(
  async (): Promise<LiveStorefrontCategory[]> => {
    const db = getDb();
    const allRows = await db
      .select({
        id: schema.categories.id,
        slug: schema.categories.slug,
        name: schema.categories.name,
        parentId: schema.categories.parentId,
        sortOrder: schema.categories.sortOrder,
        isActive: schema.categories.isActive,
      })
      .from(schema.categories)
      .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.name));

    const navigable = filterActiveNavigableCategories(allRows);
    const byId = new Map(navigable.map((r) => [r.id, r]));

    return navigable.map((row) => {
      const parent = row.parentId ? byId.get(row.parentId) : undefined;
      return {
        id: row.id,
        slug: row.slug,
        name: row.name,
        parentId: row.parentId,
        parentSlug: parent?.slug ?? null,
        parentName: parent?.name ?? null,
        sortOrder: row.sortOrder,
        description: `Small-batch ${row.name.toLowerCase()} directly from verified Indian village producers.`,
        banner: 'https://cdn.firstrainfarms.com/banners/hero-banner.webp',
      };
    });
  },
  ['catalog-active-categories'],
  { revalidate: 120, tags: ['catalog'] },
);

export async function getActiveCategories(): Promise<LiveStorefrontCategory[]> {
  if (!hasDatabaseConfigured()) {
    return [];
  }
  try {
    return await getCachedActiveCategories();
  } catch {
    return [];
  }
}

export async function getCategoryBySlug(slug: string) {
  if (slug === 'all') {
    return {
      slug: 'all',
      name: 'All Village Harvests',
      description: 'Every verified small-batch staple directly from Indian village producers.',
      banner: 'https://cdn.firstrainfarms.com/banners/hero-banner.webp',
    };
  }
  const categories = await getActiveCategories();
  return categories.find((c) => c.slug === slug) ?? null;
}
