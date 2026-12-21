'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { type StorefrontProduct } from '@/lib/catalog/sample-catalog';
import { ProductCard } from './product-card';

const MARKET_TABS = [
  { key: 'all', label: 'All Harvests' },
  { key: 'ghee-and-oils', label: 'Ghee & Oils' },
  { key: 'spices-and-masalas', label: 'Spices' },
  { key: 'pickles-and-homemade', label: 'Pickles' },
  { key: 'grains-and-millets', label: 'Millets & Grains' },
  { key: 'export', label: 'Export Ready' },
] as const;

type TabKey = (typeof MARKET_TABS)[number]['key'];

export function HomeMarketShelf({ products }: { products: StorefrontProduct[] }) {
  const [activeTab, setActiveTab] = useState<TabKey>('all');

  const counts = useMemo(() => {
    const map: Record<TabKey, number> = {
      all: products.length,
      'ghee-and-oils': products.filter((p) => p.categorySlug === 'ghee-and-oils').length,
      'spices-and-masalas': products.filter((p) => p.categorySlug === 'spices-and-masalas').length,
      'pickles-and-homemade': products.filter((p) => p.categorySlug === 'pickles-and-homemade').length,
      'grains-and-millets': products.filter((p) => p.categorySlug === 'grains-and-millets').length,
      export: products.filter((p) => p.isExportEligible).length,
    };
    return map;
  }, [products]);

  const filtered = useMemo(() => {
    if (activeTab === 'all') return products;
    if (activeTab === 'export') return products.filter((p) => p.isExportEligible);
    return products.filter((p) => p.categorySlug === activeTab);
  }, [products, activeTab]);

  return (
    <section id="market-shelf" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Crisp Underline Category Tabs + View Full Catalog */}
      <div className="flex flex-col gap-3 border-b border-frf-forest/12 sm:flex-row sm:items-end sm:justify-between">
        <div
          role="tablist"
          aria-label="Filter harvests by category"
          className="no-scrollbar -mx-4 flex items-center gap-6 overflow-x-auto px-4 sm:mx-0 sm:px-0"
        >
          {MARKET_TABS.map((tab) => {
            const count = counts[tab.key];
            if (tab.key !== 'all' && count === 0) return null;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`relative shrink-0 whitespace-nowrap pb-3 text-xs font-semibold uppercase tracking-[0.12em] transition-colors ${
                  active
                    ? 'text-frf-forest'
                    : 'text-frf-forest/50 hover:text-frf-forest'
                }`}
              >
                <span>{tab.label}</span>
                <span className="ml-1.5 font-mono text-[10px] text-frf-forest/45">{count}</span>
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] bg-frf-forest" />
                )}
              </button>
            );
          })}
        </div>

        <Link
          href="/collections/all"
          className="hidden items-center gap-1 pb-3 text-xs font-semibold uppercase tracking-[0.12em] text-frf-terracotta transition-colors hover:text-frf-forest sm:inline-flex"
        >
          Full Catalog
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Studio Product Grid */}
      <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {filtered.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>

      {/* Mobile Full Catalog Link */}
      <div className="mt-6 sm:hidden">
        <Link
          href="/collections/all"
          className="flex min-h-11 w-full items-center justify-center gap-1.5 border border-frf-forest/20 text-xs font-semibold uppercase tracking-[0.12em] text-frf-forest"
        >
          Browse Full Catalog
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </section>
  );
}
