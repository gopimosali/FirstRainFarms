import { and, asc, eq, gte, isNull, sql } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import {
  CORE_CATEGORIES,
  SAMPLE_PRODUCTS,
  type StorefrontBatch,
  type StorefrontProduct,
  type StorefrontVariant,
} from './sample-catalog';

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

function hasDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('postgres'));
}

async function fetchProductsFromDb(): Promise<StorefrontProduct[]> {
  const db = getDb();
  const todayIso = new Date().toISOString().slice(0, 10);

  // Mandatory FSSAI Expiry Hard-Gate + Approved + Soft-delete filter
  const rows = await db
    .select({
      product: schema.products,
      category: schema.categories,
      vendor: schema.vendors,
    })
    .from(schema.products)
    .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
    .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
    .where(
      and(
        eq(schema.products.approvalStatus, 'APPROVED'),
        isNull(schema.products.deletedAt),
        eq(schema.vendors.status, 'ACTIVE'),
        gte(schema.vendors.fssaiExpiresAt, todayIso),
      ),
    )
    .orderBy(asc(schema.products.title));

  if (rows.length === 0) return [];

  const variantRows = await db
    .select({
      variant: schema.productVariants,
      profile: schema.shippingProfiles,
    })
    .from(schema.productVariants)
    .innerJoin(
      schema.shippingProfiles,
      eq(schema.productVariants.shippingProfileId, schema.shippingProfiles.id),
    )
    .where(eq(schema.productVariants.isActive, true));

  const batchRows = await db
    .select()
    .from(schema.productBatches)
    .where(and(eq(schema.productBatches.status, 'ACTIVE'), sql`(on_hand - reserved) > 0`))
    .orderBy(asc(schema.productBatches.expiryDate));

  const batchesByVariant = new Map<string, StorefrontBatch[]>();
  for (const b of batchRows) {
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
      batches: batchesByVariant.get(variant.id) ?? [],
    });
    variantsByProduct.set(variant.productId, list);
  }

  return rows.map(({ product, category, vendor }) => ({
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
    fssaiLicenseNo: product.fssaiLicenseNo ?? vendor.fssaiLicenseNo,
    imageUrls: product.imageUrlsJson ?? [],
    categorySlug: category.slug,
    categoryName: category.name,
    vendorName: vendor.businessName,
    vendorVillageStory: vendor.originStoryMd ?? '',
    variants: variantsByProduct.get(product.id) ?? [],
  }));
}

export async function getAllApprovedProducts(): Promise<StorefrontProduct[]> {
  if (!hasDatabaseConfigured()) {
    return SAMPLE_PRODUCTS;
  }
  try {
    const live = await fetchProductsFromDb();
    return live.length > 0 ? live : SAMPLE_PRODUCTS;
  } catch {
    // Allow build/static prerendering when DB isn't reachable in CI
    return SAMPLE_PRODUCTS;
  }
}

export async function queryCatalogProducts(
  filters: CatalogFilterInput,
): Promise<StorefrontProduct[]> {
  const all = await getAllApprovedProducts();

  let list = all.filter((p) => {
    if (filters.category_slug && filters.category_slug !== 'all' && p.categorySlug !== filters.category_slug) {
      return false;
    }
    if (filters.search_query && filters.search_query.trim().length > 0) {
      const q = filters.search_query.trim().toLowerCase();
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
      const totalStock = p.variants.reduce(
        (sum, v) => sum + v.batches.reduce((bs, b) => bs + b.available, 0),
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
  }

  return list;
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
  const all = await getAllApprovedProducts();
  for (const product of all) {
    for (const variant of product.variants) {
      const batch = variant.batches.find((b) => b.batchCode.toUpperCase() === code);
      if (batch) return { product, variant, batch };
    }
  }
  return null;
}

export function getCategoryBySlug(slug: string) {
  if (slug === 'all') {
    return {
      slug: 'all',
      name: 'All Village Harvests',
      description: 'Every verified small-batch staple directly from Indian village producers.',
      banner: '/brand/banners/hero-banner.webp',
    };
  }
  return CORE_CATEGORIES.find((c) => c.slug === slug) ?? null;
}
