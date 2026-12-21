'use client';

import {
  parseAsBoolean,
  parseAsString,
  parseAsStringLiteral,
  useQueryStates,
} from 'nuqs';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import {
  PACKAGING_TYPE_VALUES,
  SHIPPING_TYPE_VALUES,
  SORT_BY_VALUES,
} from '@/lib/url/query-params';

const clientParsers = {
  search_query: parseAsString.withDefault(''),
  is_trial_size: parseAsBoolean.withDefault(false),
  shipping_type: parseAsStringLiteral(SHIPPING_TYPE_VALUES),
  packaging_type: parseAsStringLiteral(PACKAGING_TYPE_VALUES),
  in_stock_only: parseAsBoolean.withDefault(false),
  sort_by: parseAsStringLiteral(SORT_BY_VALUES).withDefault('featured'),
};

export function CollectionFilters({ totalCount }: { totalCount: number }) {
  const [params, setParams] = useQueryStates(clientParsers, {
    shallow: false,
    throttleMs: 250,
  });

  const hasActiveFilters = Boolean(
    params.search_query ||
      params.is_trial_size ||
      params.shipping_type ||
      params.packaging_type ||
      params.in_stock_only ||
      params.sort_by !== 'featured',
  );

  return (
    <div className="rounded-xl border border-frf-forest/10 bg-white p-3.5 shadow-2xs sm:p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Mobile-only Search Input (desktop uses the single synced header search bar) */}
        <div className="relative flex-1 lg:hidden">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-frf-forest/45" />
          <input
            type="search"
            value={params.search_query}
            onChange={(e) => setParams({ search_query: e.target.value || null })}
            placeholder="Search ghee, haldi, village origin..."
            aria-label="Search village products"
            className="h-10 w-full rounded-lg border border-frf-forest/18 bg-frf-ivory/80 pl-9 pr-4 text-sm text-frf-forest placeholder:text-frf-forest/45 focus:border-frf-forest focus:bg-white focus:outline-none"
          />
        </div>

        {/* Left summary + active search tag on desktop */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-frf-forest/70">
            <SlidersHorizontal className="h-3.5 w-3.5 text-frf-terracotta" />
            {totalCount} {totalCount === 1 ? 'product' : 'products'}
          </span>

          {params.search_query && (
            <button
              type="button"
              onClick={() => setParams({ search_query: null })}
              className="hidden items-center gap-1 rounded-lg bg-frf-cream px-2.5 py-1 text-xs font-semibold text-frf-forest hover:bg-frf-terracotta/15 hover:text-frf-terracotta lg:inline-flex"
            >
              <span>&ldquo;{params.search_query}&rdquo;</span>
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Filter Chips & Sort */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setParams({ is_trial_size: !params.is_trial_size })}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              params.is_trial_size
                ? 'border-frf-terracotta bg-frf-terracotta text-white'
                : 'border-frf-forest/15 bg-frf-ivory/60 text-frf-forest hover:border-frf-terracotta'
            }`}
          >
            Trial Packs
          </button>

          <button
            type="button"
            onClick={() =>
              setParams({
                shipping_type: params.shipping_type === 'intl_export' ? null : 'intl_export',
              })
            }
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              params.shipping_type === 'intl_export'
                ? 'border-frf-forest bg-frf-forest text-white'
                : 'border-frf-forest/15 bg-frf-ivory/60 text-frf-forest hover:border-frf-terracotta'
            }`}
          >
            Export Eligible
          </button>

          <button
            type="button"
            onClick={() => setParams({ in_stock_only: !params.in_stock_only })}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              params.in_stock_only
                ? 'border-frf-forest bg-frf-forest text-white'
                : 'border-frf-forest/15 bg-frf-ivory/60 text-frf-forest hover:border-frf-terracotta'
            }`}
          >
            In Stock Only
          </button>

          <select
            aria-label="Packaging type"
            value={params.packaging_type ?? ''}
            onChange={(e) =>
              setParams({
                packaging_type: (e.target.value || null) as (typeof PACKAGING_TYPE_VALUES)[number] | null,
              })
            }
            className="rounded-lg border border-frf-forest/15 bg-white px-3 py-1.5 text-xs font-semibold text-frf-forest focus:border-frf-forest focus:outline-none"
          >
            <option value="">All Packaging</option>
            <option value="GLASS_JAR">Glass Jar</option>
            <option value="TIN">Export Tin</option>
            <option value="POUCH">Kraft Pouch</option>
          </select>

          <select
            aria-label="Sort products"
            value={params.sort_by}
            onChange={(e) =>
              setParams({ sort_by: e.target.value as (typeof SORT_BY_VALUES)[number] })
            }
            className="rounded-lg border border-frf-forest/15 bg-white px-3 py-1.5 text-xs font-semibold text-frf-forest focus:border-frf-forest focus:outline-none"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="newest">Newest Harvest</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() =>
                setParams({
                  search_query: null,
                  is_trial_size: false,
                  shipping_type: null,
                  packaging_type: null,
                  in_stock_only: false,
                  sort_by: 'featured',
                })
              }
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-frf-terracotta hover:bg-frf-terracotta/10"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
