'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { type StorefrontProduct } from '@/lib/catalog/types';
import { ProductCard } from './product-card';

type SortKey = 'featured' | 'price_asc' | 'price_desc';

interface DynamicTile {
  key: string;
  label: string;
  thumb: string;
  count: number;
}

export function HomeMarketShelf({
  products,
  whatsappNumber,
}: {
  products: StorefrontProduct[];
  whatsappNumber?: string;
}) {
  const [activeTab, setActiveTab] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('featured');

  const tiles = useMemo<DynamicTile[]>(() => {
    const byCategory = new Map<string, DynamicTile>();
    for (const p of products) {
      const groupKey = p.parentCategorySlug ?? p.categorySlug;
      const groupLabel = p.parentCategoryName ?? p.categoryName;
      const existing = byCategory.get(groupKey);
      if (existing) {
        existing.count += 1;
      } else {
        byCategory.set(groupKey, {
          key: groupKey,
          label: groupLabel,
          thumb: p.imageUrls[0] ?? 'https://cdn.firstrainfarms.com/banners/hero-banner.webp',
          count: 1,
        });
      }
    }

    const list: DynamicTile[] = [
      {
        key: 'all',
        label: 'All Harvests',
        thumb: products[0]?.imageUrls[0] ?? 'https://cdn.firstrainfarms.com/banners/hero-banner.webp',
        count: products.length,
      },
      ...Array.from(byCategory.values()),
    ];

    const exportCount = products.filter((p) => p.isExportEligible).length;
    if (exportCount > 0) {
      const firstExport = products.find((p) => p.isExportEligible);
      list.push({
        key: 'export',
        label: 'Export Ready',
        thumb: firstExport?.imageUrls[0] ?? 'https://cdn.firstrainfarms.com/banners/hero-banner.webp',
        count: exportCount,
      });
    }

    return list;
  }, [products]);

  const displayedProducts = useMemo(() => {
    const list =
      activeTab === 'all'
        ? [...products]
        : activeTab === 'export'
          ? products.filter((p) => p.isExportEligible)
          : products.filter(
              (p) => p.categorySlug === activeTab || p.parentCategorySlug === activeTab,
            );

    if (sortBy === 'price_asc') {
      list.sort(
        (a, b) =>
          (a.variants[0]?.salePricePaise ?? 0) - (b.variants[0]?.salePricePaise ?? 0),
      );
    } else if (sortBy === 'price_desc') {
      list.sort(
        (a, b) =>
          (b.variants[0]?.salePricePaise ?? 0) - (a.variants[0]?.salePricePaise ?? 0),
      );
    }
    return list;
  }, [products, activeTab, sortBy]);

  return (
    <section
      id="shop-harvests"
      className="mx-auto max-w-7xl scroll-mt-24 px-4 py-8 sm:px-6 lg:px-8 lg:py-10"
    >
      {/* Dynamic Visual Quick-Shop Category Bar */}
      <div className="no-scrollbar -mx-4 flex items-center gap-2.5 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0">
        {tiles.map((cat) => {
          const active = activeTab === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => setActiveTab(cat.key)}
              className={`inline-flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all ${
                active
                  ? 'border-frf-forest bg-frf-forest text-white shadow-xs'
                  : 'border-frf-forest/12 bg-white text-frf-forest hover:border-frf-terracotta'
              }`}
            >
              <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-frf-cream">
                <Image
                  src={cat.thumb}
                  alt={cat.label}
                  fill
                  sizes="32px"
                  className="object-cover"
                />
              </span>
              <span>
                <span className="block text-xs font-bold leading-tight">{cat.label}</span>
                <span
                  className={`block text-[10px] ${
                    active ? 'text-frf-cream/80' : 'text-frf-forest/55'
                  }`}
                >
                  {cat.count} {cat.count === 1 ? 'item' : 'items'}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Section Title + E-Commerce Sort Control */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-bold text-frf-forest sm:text-2xl">
            {tiles.find((c) => c.key === activeTab)?.label ?? 'All Harvests'}
          </h2>
          <p className="text-xs text-frf-forest/65">
            Showing {displayedProducts.length} fresh small-batch village harvests
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-frf-forest/15 bg-white px-3 py-2 text-xs font-medium text-frf-forest">
            <SlidersHorizontal className="h-3.5 w-3.5 text-frf-terracotta" />
            <span className="sr-only">Sort products</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="bg-transparent text-xs font-semibold text-frf-forest focus:outline-none"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </label>

          <Link
            href="/shop"
            className="hidden items-center gap-1 rounded-lg border border-frf-forest/15 bg-white px-3.5 py-2 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta sm:inline-flex"
          >
            View All
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Responsive E-Commerce Product Grid */}
      <div
        className={
          displayedProducts.length === 1
            ? 'mt-5 grid max-w-md grid-cols-1 items-start gap-5'
            : displayedProducts.length === 2
              ? 'mt-5 grid grid-cols-1 items-start gap-5 sm:grid-cols-2 lg:max-w-3xl'
              : 'mt-5 grid grid-cols-1 items-start gap-5 sm:grid-cols-2 lg:grid-cols-4'
        }
      >
        {displayedProducts.map((product, index) => (
          <ProductCard
            key={product.id}
            product={product}
            priority={index < 4}
            whatsappNumber={whatsappNumber}
          />
        ))}
      </div>
    </section>
  );
}
