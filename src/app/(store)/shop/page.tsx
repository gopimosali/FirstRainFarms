import type { Metadata } from 'next';
import { createLoader, type SearchParams } from 'nuqs/server';
import { ShopCatalogShell } from '@/components/store/shop-catalog-shell';
import { computeCategoryProductCounts } from '@/lib/catalog/categories';
import {
  getActiveCategories,
  getAllApprovedProducts,
  queryCatalogProducts,
} from '@/lib/catalog/queries';
import { catalogQueryParsers } from '@/lib/url/query-params';

const loadCatalogParams = createLoader(catalogQueryParsers);

interface ShopPageProps {
  searchParams: Promise<SearchParams>;
}

export async function generateMetadata({ searchParams }: ShopPageProps): Promise<Metadata> {
  const parsed = await loadCatalogParams(searchParams);
  const hasFacetParams = Boolean(
    parsed.search_query ||
      parsed.is_trial_size ||
      parsed.shipping_type ||
      parsed.packaging_type ||
      parsed.in_stock_only ||
      parsed.min_price ||
      parsed.max_price ||
      parsed.sort_by !== 'featured',
  );

  return {
    title: 'Shop Village Harvests',
    description:
      'Shop small-batch cultured cow ghee, wood-pressed oils, heirloom spices, village pickles, fresh farm produce, and unpolished millets directly from partner Indian villages.',
    alternates: { canonical: '/shop' },
    robots: hasFacetParams ? { index: false, follow: true } : { index: true, follow: true },
  };
}

export default async function ShopPage({ searchParams }: ShopPageProps) {
  const filters = await loadCatalogParams(searchParams);

  const [allApproved, categories, products] = await Promise.all([
    getAllApprovedProducts(),
    getActiveCategories(),
    queryCatalogProducts({
      category_slug: filters.category_slug ?? 'all',
      search_query: filters.search_query,
      min_price: filters.min_price,
      max_price: filters.max_price,
      is_trial_size: filters.is_trial_size,
      shipping_type: filters.shipping_type,
      packaging_type: filters.packaging_type,
      in_stock_only: filters.in_stock_only,
      sort_by: filters.sort_by,
    }),
  ]);

  const categoryCounts = computeCategoryProductCounts(allApproved);

  return (
    <ShopCatalogShell
      title="Shop All Village Harvests"
      description="Small-batch ghee, cold-pressed oils, heirloom spices, pickles, and unpolished millets — direct from partner Indian villages with QR harvest traceability."
      activeCategorySlug={filters.category_slug ?? 'all'}
      categories={categories.map((c) => ({
        slug: c.slug,
        name: c.name,
        parentSlug: c.parentSlug,
      }))}
      products={products}
      categoryCounts={categoryCounts}
      totalCatalogCount={allApproved.length}
    />
  );
}
