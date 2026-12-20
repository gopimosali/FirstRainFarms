import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createLoader, type SearchParams } from 'nuqs/server';
import { CollectionFilters } from '@/components/store/collection-filters';
import { ProductCard } from '@/components/store/product-card';
import { getCategoryBySlug, queryCatalogProducts } from '@/lib/catalog/queries';
import { CORE_CATEGORIES } from '@/lib/catalog/sample-catalog';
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
  const category = getCategoryBySlug(slug);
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
    // Canonical hygiene: point filtered permutations back to clean collection URL
    alternates: {
      canonical: `/collections/${slug}`,
    },
    robots: hasFacetParams ? { index: false, follow: true } : { index: true, follow: true },
  };
}

export default async function CollectionPage({ params, searchParams }: CollectionPageProps) {
  const { slug } = await params;
  const category = getCategoryBySlug(slug);
  if (!category) notFound();

  const filters = await loadCatalogParams(searchParams);
  const products = await queryCatalogProducts({
    category_slug: slug,
    search_query: filters.search_query,
    min_price: filters.min_price,
    max_price: filters.max_price,
    is_trial_size: filters.is_trial_size,
    shipping_type: filters.shipping_type,
    packaging_type: filters.packaging_type,
    in_stock_only: filters.in_stock_only,
    sort_by: filters.sort_by,
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Category Pill Strip */}
      <div className="flex flex-wrap items-center gap-2 pb-6">
        <Link
          href="/collections/all"
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            slug === 'all'
              ? 'bg-frf-forest text-frf-cream'
              : 'border border-frf-forest/20 bg-white/70 text-frf-forest hover:border-frf-terracotta'
          }`}
        >
          All Harvests
        </Link>
        {CORE_CATEGORIES.map((c) => (
          <Link
            key={c.slug}
            href={`/collections/${c.slug}`}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              slug === c.slug
                ? 'bg-frf-forest text-frf-cream'
                : 'border border-frf-forest/20 bg-white/70 text-frf-forest hover:border-frf-terracotta'
            }`}
          >
            {c.name}
          </Link>
        ))}
      </div>

      {/* Header */}
      <div className="mb-6">
        <h1 className="font-heading text-3xl font-bold text-frf-forest sm:text-4xl">
          {category.name}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-frf-forest/75">
          {category.description}
        </p>
      </div>

      {/* URL-driven snake_case Filter Bar */}
      <CollectionFilters totalCount={products.length} />

      {/* Product Grid */}
      {products.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-frf-forest/15 bg-white/60 px-6 py-14 text-center">
          <h2 className="font-heading text-xl font-bold text-frf-forest">
            No matching harvests found
          </h2>
          <p className="mt-2 text-sm text-frf-forest/70">
            Try clearing a filter or exploring all small-batch village harvests.
          </p>
          <Link
            href="/collections/all"
            className="mt-5 inline-flex rounded-full bg-frf-forest px-5 py-2.5 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Browse All Harvests
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
