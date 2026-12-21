'use client';

import Link from 'next/link';
import { SlidersHorizontal, X } from 'lucide-react';
import {
  parseAsBoolean,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  useQueryStates,
} from 'nuqs';
import { useEffect, useState } from 'react';
import { CORE_CATEGORIES, type StorefrontProduct } from '@/lib/catalog/sample-catalog';
import {
  PACKAGING_TYPE_VALUES,
  SHIPPING_TYPE_VALUES,
  SORT_BY_VALUES,
} from '@/lib/url/query-params';
import { ProductCard } from './product-card';

const clientParsers = {
  search_query: parseAsString.withDefault(''),
  min_price: parseAsInteger,
  max_price: parseAsInteger,
  is_trial_size: parseAsBoolean.withDefault(false),
  shipping_type: parseAsStringLiteral(SHIPPING_TYPE_VALUES),
  packaging_type: parseAsStringLiteral(PACKAGING_TYPE_VALUES),
  in_stock_only: parseAsBoolean.withDefault(false),
  sort_by: parseAsStringLiteral(SORT_BY_VALUES).withDefault('featured'),
};

const PRICE_BUCKETS = [
  { key: 'any', label: 'Any Price', min: null, max: null },
  { key: 'under_500', label: 'Under ₹500', min: null, max: 500 },
  { key: '500_1000', label: '₹500 – ₹1,000', min: 500, max: 1000 },
  { key: 'over_1000', label: 'Above ₹1,000', min: 1000, max: null },
] as const;

const PACKAGING_OPTIONS: Array<{
  value: (typeof PACKAGING_TYPE_VALUES)[number];
  label: string;
}> = [
  { value: 'GLASS_JAR', label: 'Glass Jar' },
  { value: 'TIN', label: 'Export Tin' },
  { value: 'POUCH', label: 'Kraft Pouch' },
];

export interface ShopCatalogShellProps {
  title: string;
  description: string;
  activeCategorySlug: string;
  products: StorefrontProduct[];
  categoryCounts: Record<string, number>;
  totalCatalogCount: number;
}

export function ShopCatalogShell({
  title,
  description,
  activeCategorySlug,
  products,
  categoryCounts,
  totalCatalogCount,
}: ShopCatalogShellProps) {
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [params, setParams] = useQueryStates(clientParsers, {
    shallow: false,
    throttleMs: 150,
  });

  useEffect(() => {
    if (!mobileFiltersOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobileFiltersOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileFiltersOpen]);

  const activePriceKey =
    params.min_price == null && params.max_price === 500
      ? 'under_500'
      : params.min_price === 500 && params.max_price === 1000
        ? '500_1000'
        : params.min_price === 1000 && params.max_price == null
          ? 'over_1000'
          : 'any';

  const activeFilterCount =
    (params.search_query ? 1 : 0) +
    (params.is_trial_size ? 1 : 0) +
    (params.shipping_type ? 1 : 0) +
    (params.packaging_type ? 1 : 0) +
    (params.in_stock_only ? 1 : 0) +
    (activePriceKey !== 'any' ? 1 : 0);

  function clearAllFilters() {
    void setParams({
      search_query: null,
      min_price: null,
      max_price: null,
      is_trial_size: false,
      shipping_type: null,
      packaging_type: null,
      in_stock_only: false,
      sort_by: 'featured',
    });
  }

  function renderFilterSections(onNavigate?: () => void) {
    return (
      <div className="space-y-6">
        {/* 1. Category */}
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-frf-forest/55">
            Category
          </h3>
          <ul className="mt-2.5 space-y-1">
            <li>
              <Link
                href="/shop"
                onClick={onNavigate}
                className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors ${
                  activeCategorySlug === 'all'
                    ? 'bg-frf-forest font-bold text-white'
                    : 'font-medium text-frf-forest/85 hover:bg-frf-ivory'
                }`}
              >
                <span>All Products</span>
                <span
                  className={`font-mono text-[11px] ${
                    activeCategorySlug === 'all' ? 'text-frf-cream/85' : 'text-frf-forest/45'
                  }`}
                >
                  {totalCatalogCount}
                </span>
              </Link>
            </li>
            {CORE_CATEGORIES.map((c) => {
              const count = categoryCounts[c.slug] ?? 0;
              if (count === 0 && activeCategorySlug !== c.slug) return null;
              const active = activeCategorySlug === c.slug;
              return (
                <li key={c.slug}>
                  <Link
                    href={`/collections/${c.slug}`}
                    onClick={onNavigate}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors ${
                      active
                        ? 'bg-frf-forest font-bold text-white'
                        : 'font-medium text-frf-forest/85 hover:bg-frf-ivory'
                    }`}
                  >
                    <span className="truncate pr-2">{c.name}</span>
                    <span
                      className={`font-mono text-[11px] ${
                        active ? 'text-frf-cream/85' : 'text-frf-forest/45'
                      }`}
                    >
                      {count}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {/* 2. Delivery & Packs */}
        <div className="border-t border-frf-forest/10 pt-5">
          <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-frf-forest/55">
            Delivery &amp; Packs
          </h3>
          <div className="mt-3 space-y-2.5">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-frf-forest">
              <input
                type="checkbox"
                checked={params.shipping_type === 'intl_export'}
                onChange={() =>
                  setParams({
                    shipping_type: params.shipping_type === 'intl_export' ? null : 'intl_export',
                  })
                }
                className="h-4 w-4 rounded border-frf-forest/30 accent-frf-forest"
              />
              <span>Weekly Export Ready (US/UK/UAE)</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-frf-forest">
              <input
                type="checkbox"
                checked={params.is_trial_size}
                onChange={() => setParams({ is_trial_size: !params.is_trial_size })}
                className="h-4 w-4 rounded border-frf-forest/30 accent-frf-forest"
              />
              <span>Trial Packs (from ₹299)</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-frf-forest">
              <input
                type="checkbox"
                checked={params.in_stock_only}
                onChange={() => setParams({ in_stock_only: !params.in_stock_only })}
                className="h-4 w-4 rounded border-frf-forest/30 accent-frf-forest"
              />
              <span>In Stock Only</span>
            </label>
          </div>
        </div>

        {/* 3. Packaging */}
        <div className="border-t border-frf-forest/10 pt-5">
          <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-frf-forest/55">
            Packaging
          </h3>
          <div className="mt-3 space-y-2.5">
            {PACKAGING_OPTIONS.map((opt) => {
              const checked = params.packaging_type === opt.value;
              return (
                <label
                  key={opt.value}
                  className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-frf-forest"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setParams({
                        packaging_type: checked ? null : opt.value,
                      })
                    }
                    className="h-4 w-4 rounded border-frf-forest/30 accent-frf-forest"
                  />
                  <span>{opt.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* 4. Price Range */}
        <div className="border-t border-frf-forest/10 pt-5">
          <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-frf-forest/55">
            Price Range
          </h3>
          <div className="mt-3 space-y-2">
            {PRICE_BUCKETS.map((bucket) => {
              const checked = activePriceKey === bucket.key;
              return (
                <label
                  key={bucket.key}
                  className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-frf-forest"
                >
                  <input
                    type="radio"
                    name="price-range"
                    checked={checked}
                    onChange={() =>
                      setParams({
                        min_price: bucket.min,
                        max_price: bucket.max,
                      })
                    }
                    className="h-4 w-4 accent-frf-forest"
                  />
                  <span>{bucket.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Page Title */}
      <div className="border-b border-frf-forest/10 pb-5">
        <h1 className="font-heading text-2xl font-bold text-frf-forest sm:text-3xl">{title}</h1>
        <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-frf-forest/70 sm:text-sm">
          {description}
        </p>
      </div>

      {/* Mobile Sticky Filter + Sort Action Bar (< lg) */}
      <div className="mt-4 flex items-center gap-2.5 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileFiltersOpen(true)}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-frf-forest/18 bg-white px-4 text-xs font-bold text-frf-forest shadow-2xs"
        >
          <SlidersHorizontal className="h-4 w-4 text-frf-terracotta" />
          <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>

        <label className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-frf-forest/18 bg-white px-3 text-xs font-bold text-frf-forest shadow-2xs">
          <span className="sr-only">Sort products</span>
          <select
            value={params.sort_by}
            onChange={(e) =>
              setParams({ sort_by: e.target.value as (typeof SORT_BY_VALUES)[number] })
            }
            className="w-full bg-transparent text-center text-xs font-bold text-frf-forest focus:outline-none"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="newest">Newest Harvest</option>
          </select>
        </label>
      </div>

      {/* Main 2-Column E-Commerce Layout: Sticky Left Filter Sidebar + 3-Col Product Grid */}
      <div className="mt-6 flex items-start gap-7">
        {/* Desktop Sticky Left Filter Rail */}
        <aside
          aria-label="Product filters"
          className="sticky top-28 hidden w-[252px] shrink-0 rounded-xl border border-frf-forest/10 bg-white p-5 shadow-2xs lg:block"
        >
          <div className="mb-4 flex items-center justify-between border-b border-frf-forest/10 pb-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-forest">
              <SlidersHorizontal className="h-3.5 w-3.5 text-frf-terracotta" />
              Filters
            </span>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-[11px] font-bold text-frf-terracotta hover:text-frf-forest"
              >
                Clear all
              </button>
            )}
          </div>
          {renderFilterSections()}
        </aside>

        {/* Right Product Catalog Area */}
        <div className="min-w-0 flex-1">
          {/* Desktop Results Count + Active Chips + Sort */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-frf-forest/70">
                Showing <strong className="text-frf-forest">{products.length}</strong>{' '}
                {products.length === 1 ? 'product' : 'products'}
              </span>

              {params.search_query && (
                <button
                  type="button"
                  onClick={() => setParams({ search_query: null })}
                  className="inline-flex items-center gap-1 rounded-md bg-frf-cream px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-terracotta/15 hover:text-frf-terracotta"
                >
                  &ldquo;{params.search_query}&rdquo;
                  <X className="h-3 w-3" />
                </button>
              )}

              {params.shipping_type === 'intl_export' && (
                <button
                  type="button"
                  onClick={() => setParams({ shipping_type: null })}
                  className="inline-flex items-center gap-1 rounded-md bg-frf-cream px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-terracotta/15 hover:text-frf-terracotta"
                >
                  Export Ready <X className="h-3 w-3" />
                </button>
              )}

              {params.is_trial_size && (
                <button
                  type="button"
                  onClick={() => setParams({ is_trial_size: false })}
                  className="inline-flex items-center gap-1 rounded-md bg-frf-cream px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-terracotta/15 hover:text-frf-terracotta"
                >
                  Trial Packs <X className="h-3 w-3" />
                </button>
              )}

              {params.packaging_type && (
                <button
                  type="button"
                  onClick={() => setParams({ packaging_type: null })}
                  className="inline-flex items-center gap-1 rounded-md bg-frf-cream px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-terracotta/15 hover:text-frf-terracotta"
                >
                  {PACKAGING_OPTIONS.find((o) => o.value === params.packaging_type)?.label ??
                    params.packaging_type}
                  <X className="h-3 w-3" />
                </button>
              )}

              {activePriceKey !== 'any' && (
                <button
                  type="button"
                  onClick={() => setParams({ min_price: null, max_price: null })}
                  className="inline-flex items-center gap-1 rounded-md bg-frf-cream px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-terracotta/15 hover:text-frf-terracotta"
                >
                  {PRICE_BUCKETS.find((b) => b.key === activePriceKey)?.label}
                  <X className="h-3 w-3" />
                </button>
              )}

              {activeFilterCount > 1 && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-[11px] font-bold text-frf-terracotta underline underline-offset-2"
                >
                  Reset all
                </button>
              )}
            </div>

            <label className="hidden items-center gap-2 rounded-lg border border-frf-forest/15 bg-white px-3 py-2 text-xs font-semibold text-frf-forest lg:inline-flex">
              <span className="text-frf-forest/55">Sort:</span>
              <select
                aria-label="Sort products"
                value={params.sort_by}
                onChange={(e) =>
                  setParams({ sort_by: e.target.value as (typeof SORT_BY_VALUES)[number] })
                }
                className="bg-transparent text-xs font-bold text-frf-forest focus:outline-none"
              >
                <option value="featured">Featured</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="newest">Newest Harvest</option>
              </select>
            </label>
          </div>

          {/* Product Grid */}
          {products.length === 0 ? (
            <div className="rounded-2xl border border-frf-forest/10 bg-white px-6 py-14 text-center shadow-2xs">
              <h2 className="font-heading text-xl font-bold text-frf-forest">
                No matching harvests found
              </h2>
              <p className="mt-2 text-xs text-frf-forest/70 sm:text-sm">
                Try adjusting or clearing one of your filters to see all available village harvests.
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-frf-forest px-5 text-xs font-bold text-white hover:bg-frf-terracotta"
              >
                Clear All Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Slide-Over Filter Drawer */}
      {mobileFiltersOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Filter products"
          className="fixed inset-0 z-50 flex justify-end lg:hidden"
        >
          <div
            className="fixed inset-0 bg-frf-forest/40 backdrop-blur-[2px]"
            onClick={() => setMobileFiltersOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[86vw] max-w-sm flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-frf-forest/12 px-5 py-4">
              <span className="font-heading text-base font-bold text-frf-forest">Filters</span>
              <div className="flex items-center gap-3">
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="text-xs font-bold text-frf-terracotta"
                  >
                    Clear all
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close filters"
                  onClick={() => setMobileFiltersOpen(false)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-frf-forest hover:bg-frf-ivory"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              {renderFilterSections(() => setMobileFiltersOpen(false))}
            </div>

            <div className="border-t border-frf-forest/12 bg-white p-4">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="flex min-h-11 w-full items-center justify-center rounded-lg bg-frf-forest text-xs font-bold text-white hover:bg-frf-terracotta"
              >
                Show {products.length} {products.length === 1 ? 'Product' : 'Products'}
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
