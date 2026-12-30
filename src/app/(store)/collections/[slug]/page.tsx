import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createLoader, type SearchParams } from 'nuqs/server';
import { ShopCatalogShell } from '@/components/store/shop-catalog-shell';
import { computeCategoryProductCounts } from '@/lib/catalog/categories';
import {
  computeCatalogFacets,
  getActiveCategories,
  getAllApprovedProducts,
  getCategoryBySlug,
  queryCatalogProducts,
} from '@/lib/catalog/queries';
import { getPaymentSupportSettings } from '@/lib/settings/storefront-settings';
import { catalogQueryParsers } from '@/lib/url/query-params';

const loadCatalogParams = createLoader(catalogQueryParsers);

interface CollectionPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}

export async function generateMetadata({
  params,
  searchParams,
}: CollectionPageProps): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) return { title: 'Collection Not Found' };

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
    title: category.name,
    description: category.description,
    alternates: {
      canonical: slug === 'all' ? '/shop' : `/collections/${slug}`,
    },
    robots: hasFacetParams ? { index: false, follow: true } : { index: true, follow: true },
  };
}

export default async function CollectionPage({ params, searchParams }: CollectionPageProps) {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) notFound();

  const filters = await loadCatalogParams(searchParams);
  const [allApproved, categories, products, paymentSupport] = await Promise.all([
    getAllApprovedProducts(),
    getActiveCategories(),
    queryCatalogProducts({
      category_slug: slug,
      search_query: filters.search_query,
      min_price: filters.min_price,
      max_price: filters.max_price,
      is_trial_size: filters.is_trial_size,
      shipping_type: filters.shipping_type,
      packaging_type: filters.packaging_type,
      in_stock_only: filters.in_stock_only,
      sort_by: filters.sort_by,
    }),
    getPaymentSupportSettings(),
  ]);

  const categoryCounts = computeCategoryProductCounts(allApproved);
  const catalogFacets = computeCatalogFacets(allApproved);

  return (
    <ShopCatalogShell
      title={category.name}
      description={category.description}
      activeCategorySlug={slug}
      categories={categories.map((c) => ({
        slug: c.slug,
        name: c.name,
        parentSlug: c.parentSlug,
      }))}
      products={products}
      categoryCounts={categoryCounts}
      totalCatalogCount={allApproved.length}
      catalogFacets={catalogFacets}
      whatsappNumber={paymentSupport.whatsapp_number}
    />
  );
}
