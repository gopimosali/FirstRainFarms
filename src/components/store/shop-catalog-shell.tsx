'use client';

import Link from 'next/link';
import {
  ChevronDown,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  parseAsBoolean,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  useQueryStates,
} from 'nuqs';
import { useEffect, useState } from 'react';
import { type StorefrontProduct } from '@/lib/catalog/types';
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

const PRICE_PRESETS = [
  { label: 'Under ₹500', min: null, max: 500 },
  { label: '₹500–₹1k', min: 500, max: 1000 },
  { label: '₹1k–₹2k', min: 1000, max: 2000 },
  { label: '₹2k+', min: 2000, max: null },
] as const;

const PACKAGING_OPTIONS: Array<{
  value: (typeof PACKAGING_TYPE_VALUES)[number];
  label: string;
}> = [
  { value: 'GLASS_JAR', label: 'Glass Jar' },
  { value: 'TIN', label: 'Export Tin' },
  { value: 'POUCH', label: 'Kraft Pouch' },
  { value: 'BOX', label: 'Farm Box' },
  { value: 'PET_EXPORT', label: 'Export Bottle' },
];

export interface ShopCatalogFacets {
  packagingTypes: Array<(typeof PACKAGING_TYPE_VALUES)[number]>;
  maxPriceRupees: number;
  hasTrialPacks: boolean;
  hasExportProducts: boolean;
  hasLocalFreshProducts: boolean;
}

export interface ShopCatalogShellProps {
  title: string;
  description: string;
  activeCategorySlug: string;
  categories: Array<{ slug: string; name: string; parentSlug?: string | null }>;
  products: StorefrontProduct[];
  categoryCounts: Record<string, number>;
  totalCatalogCount: number;
  catalogFacets?: ShopCatalogFacets;
  whatsappNumber?: string;
}

export function ShopCatalogShell({
  title,
  activeCategorySlug,
  categories,
  products,
  categoryCounts,
  totalCatalogCount,
  catalogFacets,
  whatsappNumber,
}: ShopCatalogShellProps) {
  const [sortOpen, setSortOpen] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const [params, setParams] = useQueryStates(clientParsers, {
    shallow: false,
    throttleMs: 250,
  });

  useEffect(() => {
    if (!mobileFiltersOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobileFiltersOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileFiltersOpen]);

  const activeFilterCount =
    (params.is_trial_size ? 1 : 0) +
    (params.shipping_type ? 1 : 0) +
    (params.packaging_type ? 1 : 0) +
    (params.in_stock_only ? 1 : 0) +
    (params.min_price != null || params.max_price != null ? 1 : 0);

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

  const facets: ShopCatalogFacets = catalogFacets ?? {
    packagingTypes: Array.from(
      new Set(products.flatMap((p) => p.variants.map((v) => v.packagingType))),
    ),
    maxPriceRupees: Math.ceil(
      Math.max(0, ...products.flatMap((p) => p.variants.map((v) => v.salePricePaise))) / 100,
    ),
    hasTrialPacks: products.some((p) => p.variants.some((v) => v.isTrialSize)),
    hasExportProducts: products.some((p) => p.isExportEligible),
    hasLocalFreshProducts: products.some((p) =>
      p.variants.some((v) => v.shippingProfileCode === 'LOCAL_FRESH'),
    ),
  };

  const visiblePricePresets = PRICE_PRESETS.filter((preset) => {
    const isSelected = params.min_price === preset.min && params.max_price === preset.max;
    if (isSelected) return true;
    if (facets.maxPriceRupees <= 0) return true;
    if (preset.min !== null && facets.maxPriceRupees < preset.min) return false;
    return true;
  });

  const visiblePackagingOptions = PACKAGING_OPTIONS.filter(
    (opt) =>
      facets.packagingTypes.includes(opt.value) || params.packaging_type === opt.value,
  );
  const showPackagingFilter =
    visiblePackagingOptions.length > 1 || Boolean(params.packaging_type);
  const showShippingFilter = facets.hasExportProducts || Boolean(params.shipping_type);
  const showTrialPacksFilter = facets.hasTrialPacks || params.is_trial_size;
  const showCombosPill = facets.hasTrialPacks || totalCatalogCount >= 3;

  function renderSidebarCards(idPrefix: string) {
    const deliveryMode =
      params.shipping_type === 'intl_export'
        ? 'export'
        : params.shipping_type === 'pan_india'
          ? 'india'
          : 'all';

    return (
      <div className="space-y-4">
        {/* Card 1: Collapsible Sort Card (Filmbase style) */}
        <div className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-[0_1px_4px_rgba(30,63,50,0.04)]">
          <button
            type="button"
            aria-expanded={sortOpen}
            onClick={() => setSortOpen((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-bold text-frf-forest"
          >
            <span>Sort</span>
            <ChevronDown
              className={`h-4 w-4 text-frf-forest/60 transition-transform ${
                sortOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {sortOpen && (
            <div className="border-t border-frf-forest/10 px-4 pb-4 pt-3">
              <label htmlFor={`${idPrefix}-sort-by`} className="block">
                <span className="text-xs font-medium text-frf-forest/70">Sort Results By</span>
                <select
                  id={`${idPrefix}-sort-by`}
                  name="sort_by"
                  aria-label="Sort results by"
                  value={params.sort_by}
                  onChange={(e) =>
                    setParams({ sort_by: e.target.value as (typeof SORT_BY_VALUES)[number] })
                  }
                  className="mt-2 h-10 w-full rounded-lg border border-frf-forest/18 bg-white px-3 text-xs font-semibold text-frf-forest focus:border-frf-forest focus:outline-none"
                >
                  <option value="featured">Available First</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="newest">Newest Harvest</option>
                </select>
              </label>
            </div>
          )}
        </div>

        {/* Card 2: Collapsible Filters Card (Filmbase style) */}
        <div className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-[0_1px_4px_rgba(30,63,50,0.04)]">
          <button
            type="button"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-bold text-frf-forest"
          >
            <span className="inline-flex items-center gap-2">
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-frf-terracotta px-2 py-0.5 text-[10px] font-bold text-white">
                  {activeFilterCount}
                </span>
              )}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-frf-forest/60 transition-transform ${
                filtersOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {filtersOpen && (
            <div className="divide-y divide-frf-forest/10 border-t border-frf-forest/10">
              {/* 1. Segmented Delivery Toggle (shown when export items exist or filter is active) */}
              {showShippingFilter && (
                <div className="p-4">
                  <p className="text-xs font-medium text-frf-forest/70">Shipping</p>
                  <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                    {[
                      { key: 'all', label: 'All', val: null },
                      { key: 'india', label: 'India', val: 'pan_india' as const },
                      { key: 'export', label: 'Export', val: 'intl_export' as const },
                    ].map((opt) => {
                      const active = deliveryMode === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setParams({ shipping_type: opt.val })}
                          className={`min-h-9 rounded-lg border text-xs font-semibold transition-colors ${
                            active
                              ? 'border-frf-terracotta bg-frf-terracotta text-white shadow-2xs'
                              : 'border-frf-forest/15 bg-white text-frf-forest hover:border-frf-forest/40'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 2. Price Range (Min to Max + Dynamic Quick Presets) */}
              <div className="p-4">
                <p className="text-xs font-medium text-frf-forest/70">Price (₹)</p>
                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    id={`${idPrefix}-min-price`}
                    name="min_price"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    placeholder="Min"
                    aria-label="Minimum price in rupees"
                    value={params.min_price ?? ''}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      setParams({ min_price: val === '' ? null : Math.max(0, Number(val)) });
                    }}
                    className="h-9 w-full rounded-lg border border-frf-forest/18 bg-white px-2.5 text-xs text-frf-forest placeholder:text-frf-forest/40 focus:border-frf-forest focus:outline-none"
                  />
                  <span className="text-xs text-frf-forest/45">to</span>
                  <input
                    id={`${idPrefix}-max-price`}
                    name="max_price"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    placeholder="Max"
                    aria-label="Maximum price in rupees"
                    value={params.max_price ?? ''}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      setParams({ max_price: val === '' ? null : Math.max(0, Number(val)) });
                    }}
                    className="h-9 w-full rounded-lg border border-frf-forest/18 bg-white px-2.5 text-xs text-frf-forest placeholder:text-frf-forest/40 focus:border-frf-forest focus:outline-none"
                  />
                </div>
                {visiblePricePresets.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {visiblePricePresets.map((preset) => {
                      const active =
                        params.min_price === preset.min && params.max_price === preset.max;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            setParams(
                              active
                                ? { min_price: null, max_price: null }
                                : { min_price: preset.min, max_price: preset.max },
                            )
                          }
                          className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                            active
                              ? 'bg-frf-forest text-white'
                              : 'bg-frf-ivory text-frf-forest/75 hover:bg-frf-cream'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. Packaging Dropdown (shown only when multiple packaging types exist in catalog) */}
              {showPackagingFilter && (
                <div className="p-4">
                  <label htmlFor={`${idPrefix}-packaging`} className="block">
                    <span className="text-xs font-medium text-frf-forest/70">Packaging</span>
                    <select
                      id={`${idPrefix}-packaging`}
                      name="packaging_type"
                      aria-label="Packaging type"
                      value={params.packaging_type ?? ''}
                      onChange={(e) =>
                        setParams({
                          packaging_type: (e.target.value || null) as
                            | (typeof PACKAGING_TYPE_VALUES)[number]
                            | null,
                        })
                      }
                      className="mt-2 h-10 w-full rounded-lg border border-frf-forest/18 bg-white px-3 text-xs font-semibold text-frf-forest focus:border-frf-forest focus:outline-none"
                    >
                      <option value="">All Packaging</option>
                      {visiblePackagingOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {/* 4. Checkbox Rows */}
              <div className="space-y-3 p-4">
                {showTrialPacksFilter && (
                  <label
                    htmlFor={`${idPrefix}-trial-packs`}
                    className="flex cursor-pointer items-center justify-between text-xs font-medium text-frf-forest"
                  >
                    <span>Trial Packs Only</span>
                    <input
                      id={`${idPrefix}-trial-packs`}
                      name="is_trial_size"
                      type="checkbox"
                      checked={params.is_trial_size}
                      onChange={() => setParams({ is_trial_size: !params.is_trial_size })}
                      className="h-4 w-4 rounded border-frf-forest/30 accent-frf-terracotta"
                    />
                  </label>
                )}

                <label
                  htmlFor={`${idPrefix}-in-stock`}
                  className="flex cursor-pointer items-center justify-between text-xs font-medium text-frf-forest"
                >
                  <span>In Stock Only</span>
                  <input
                    id={`${idPrefix}-in-stock`}
                    name="in_stock_only"
                    type="checkbox"
                    checked={params.in_stock_only}
                    onChange={() => setParams({ in_stock_only: !params.in_stock_only })}
                    className="h-4 w-4 rounded border-frf-forest/30 accent-frf-terracotta"
                  />
                </label>
              </div>

              {(activeFilterCount > 0 || params.search_query || params.sort_by !== 'featured') && (
                <div className="p-3.5">
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="flex min-h-9 w-full items-center justify-center rounded-lg border border-frf-terracotta/30 text-xs font-bold text-frf-terracotta transition-colors hover:bg-frf-terracotta hover:text-white"
                  >
                    Reset All Filters
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const activeCategoryObj = categories.find((c) => c.slug === activeCategorySlug) ?? null;
  const activeTopLevelSlug =
    activeCategorySlug === 'all'
      ? 'all'
      : (activeCategoryObj?.parentSlug ?? activeCategorySlug);
  const topLevelCategories = categories.filter((c) => !c.parentSlug);
  const activeParentCategory =
    activeTopLevelSlug !== 'all'
      ? topLevelCategories.find((c) => c.slug === activeTopLevelSlug) ?? null
      : null;
  const visibleSubcategories =
    activeTopLevelSlug !== 'all'
      ? categories.filter(
          (c) =>
            c.parentSlug === activeTopLevelSlug &&
            ((categoryCounts[c.slug] ?? 0) > 0 || activeCategorySlug === c.slug),
        )
      : [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Breadcrumb when viewing a subcategory */}
      {activeCategoryObj?.parentSlug && activeParentCategory && (
        <nav
          aria-label="Category breadcrumb"
          className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-frf-forest/65"
        >
          <Link href="/shop" className="hover:text-frf-terracotta">
            Shop
          </Link>
          <span>/</span>
          <Link
            href={`/collections/${activeParentCategory.slug}`}
            className="hover:text-frf-terracotta"
          >
            {activeParentCategory.name}
          </Link>
          <span>/</span>
          <span className="font-semibold text-frf-forest">{activeCategoryObj.name}</span>
        </nav>
      )}

      {/* 1. Title + Inline Count Badge (Filmbase style: "Shop Harvests  5 of 5") */}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-2xl font-bold text-frf-forest sm:text-3xl">{title}</h1>
        <span className="rounded-full bg-frf-cream px-3 py-1 font-mono text-xs font-semibold text-frf-forest/75">
          {products.length} of {totalCatalogCount}
        </span>
      </div>

      {/* 2. Top-Level Category Pill Bar directly under Title */}
      <div className="no-scrollbar -mx-4 mt-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <Link
          href="/shop"
          className={`inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-xs font-semibold transition-colors ${
            activeTopLevelSlug === 'all'
              ? 'border-frf-forest bg-frf-forest text-white shadow-2xs'
              : 'border-frf-forest/15 bg-white text-frf-forest/85 hover:border-frf-terracotta hover:text-frf-terracotta'
          }`}
        >
          All Harvests
        </Link>
        {topLevelCategories.map((c) => {
          const count = categoryCounts[c.slug] ?? 0;
          if (count === 0 && activeTopLevelSlug !== c.slug) return null;
          const active = activeTopLevelSlug === c.slug;
          return (
            <Link
              key={c.slug}
              href={`/collections/${c.slug}`}
              className={`inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-xs font-semibold transition-colors ${
                active
                  ? 'border-frf-forest bg-frf-forest text-white shadow-2xs'
                  : 'border-frf-forest/15 bg-white text-frf-forest/85 hover:border-frf-terracotta hover:text-frf-terracotta'
              }`}
            >
              {c.name}
            </Link>
          );
        })}
        {showCombosPill && (
          <Link
            href="/gifting"
            className="inline-flex min-h-10 shrink-0 items-center rounded-full border border-frf-forest/15 bg-white px-4 text-xs font-semibold text-frf-forest/85 transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
          >
            Combos &amp; Gifting
          </Link>
        )}
      </div>

      {/* 2b. Contextual Subcategory Pill Strip (shown when active top-level aisle has subcategories) */}
      {visibleSubcategories.length > 0 && activeParentCategory && (
        <div
          aria-label={`${activeParentCategory.name} subcategories`}
          className="no-scrollbar -mx-4 mt-2.5 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
        >
          <Link
            href={`/collections/${activeParentCategory.slug}`}
            className={`inline-flex min-h-9 shrink-0 items-center rounded-full border px-3.5 text-[11px] font-semibold transition-colors ${
              activeCategorySlug === activeParentCategory.slug
                ? 'border-frf-terracotta bg-frf-terracotta text-white'
                : 'border-frf-forest/12 bg-frf-cream/65 text-frf-forest/80 hover:border-frf-terracotta hover:text-frf-terracotta'
            }`}
          >
            All {activeParentCategory.name}
          </Link>
          {visibleSubcategories.map((sub) => {
            const active = activeCategorySlug === sub.slug;
            const subCount = categoryCounts[sub.slug] ?? 0;
            return (
              <Link
                key={sub.slug}
                href={`/collections/${sub.slug}`}
                className={`inline-flex min-h-9 shrink-0 items-center rounded-full border px-3.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-frf-terracotta bg-frf-terracotta text-white'
                    : 'border-frf-forest/12 bg-frf-cream/65 text-frf-forest/80 hover:border-frf-terracotta hover:text-frf-terracotta'
                }`}
              >
                {sub.name}
                {subCount > 0 && (
                  <span className={`ml-1 font-mono text-[10px] ${active ? 'text-white/85' : 'text-frf-forest/55'}`}>
                    ({subCount})
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      )}

      {/* 3. Main 2-Column Layout (260px Left Collapsible Cards + Right Search/View Toolbar & Grid) */}
      <div className="mt-6 flex items-start gap-6">
        {/* Desktop Sticky Left Sidebar (Sort Card + Filters Card) */}
        <aside aria-label="Sort and filter products" className="sticky top-24 hidden w-[260px] shrink-0 lg:block">
          {renderSidebarCards('desktop')}
        </aside>

        {/* Right Column: Search Input + Grid/List Toggle + Product Grid */}
        <div className="min-w-0 flex-1">
          {/* Top Search Bar + Mobile Filters Button + Grid/List Toggle */}
          <div className="mb-5 flex items-center gap-2.5">
            {/* Mobile Filter Trigger */}
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-frf-forest/15 bg-white px-3.5 text-xs font-bold text-frf-forest shadow-2xs lg:hidden"
            >
              <SlidersHorizontal className="h-4 w-4 text-frf-terracotta" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>

            {/* Full-Width Filmbase-Style Live Search Input */}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-frf-forest/45" />
              <input
                id="catalog-search-input"
                name="search_query"
                type="search"
                value={params.search_query}
                onChange={(e) => setParams({ search_query: e.target.value || null })}
                placeholder="Search harvests, villages, or batches..."
                aria-label="Search harvests"
                className="h-11 w-full rounded-xl border border-frf-forest/12 bg-white pl-10 pr-10 text-sm text-frf-forest shadow-[0_1px_4px_rgba(30,63,50,0.04)] placeholder:text-frf-forest/45 focus:border-frf-forest focus:outline-none"
              />
              {params.search_query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setParams({ search_query: null })}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-frf-forest/45 hover:text-frf-terracotta"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Grid / List View Toggle (Filmbase top-right toggle) */}
            <div
              role="group"
              aria-label="Switch product layout"
              className="hidden h-11 shrink-0 items-center gap-1 rounded-xl border border-frf-forest/12 bg-white p-1 shadow-[0_1px_4px_rgba(30,63,50,0.04)] sm:inline-flex"
            >
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-frf-terracotta text-white shadow-2xs'
                    : 'text-frf-forest/60 hover:bg-frf-ivory hover:text-frf-forest'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                  viewMode === 'list'
                    ? 'bg-frf-terracotta text-white shadow-2xs'
                    : 'text-frf-forest/60 hover:bg-frf-ivory hover:text-frf-forest'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Product Grid or List */}
          {products.length === 0 ? (
            <div className="rounded-2xl border border-frf-forest/10 bg-white px-6 py-14 text-center shadow-2xs">
              <h2 className="font-heading text-xl font-bold text-frf-forest">
                No matching harvests found
              </h2>
              <p className="mt-2 text-xs text-frf-forest/70 sm:text-sm">
                Try clearing a filter or broadening your price range.
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-frf-forest px-5 text-xs font-bold text-white hover:bg-frf-terracotta"
              >
                Reset Filters
              </button>
            </div>
          ) : viewMode === 'list' ? (
            <div className="space-y-4">
              {products.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  layout="list"
                  priority={index < 3}
                  whatsappNumber={whatsappNumber}
                />
              ))}
            </div>
          ) : (
            <div
              className={
                products.length === 1
                  ? 'grid max-w-md grid-cols-1 items-start gap-5'
                  : products.length === 2
                    ? 'grid grid-cols-1 items-start gap-5 sm:grid-cols-2'
                    : 'grid grid-cols-1 items-start gap-5 sm:grid-cols-2 xl:grid-cols-3'
              }
            >
              {products.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  layout="grid"
                  priority={index < 3}
                  whatsappNumber={whatsappNumber}
                />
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
          aria-label="Sort and filter products"
          className="fixed inset-0 z-50 flex justify-end lg:hidden"
        >
          <div
            className="fixed inset-0 bg-frf-forest/40 backdrop-blur-[2px]"
            onClick={() => setMobileFiltersOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[88vw] max-w-sm flex-col bg-frf-ivory shadow-2xl">
            <div className="flex items-center justify-between border-b border-frf-forest/12 bg-white px-5 py-4">
              <span className="font-heading text-base font-bold text-frf-forest">
                Sort &amp; Filters
              </span>
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setMobileFiltersOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-frf-forest hover:bg-frf-ivory"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">{renderSidebarCards('mobile')}</div>

            <div className="border-t border-frf-forest/12 bg-white p-4">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="flex min-h-11 w-full items-center justify-center rounded-lg bg-frf-forest text-xs font-bold text-white hover:bg-frf-terracotta"
              >
                Show {products.length} of {totalCatalogCount} Harvests
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
