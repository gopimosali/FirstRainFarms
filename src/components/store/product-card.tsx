'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Check, Plus } from 'lucide-react';
import { useState } from 'react';
import { type StorefrontProduct } from '@/lib/catalog/sample-catalog';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

export function ProductCard({ product }: { product: StorefrontProduct }) {
  const [selectedVariantId, setSelectedVariantId] = useState(product.variants[0]?.id ?? '');
  const [justAdded, setJustAdded] = useState(false);
  const destinationCountry = useDeliveryContextStore((s) => s.destination_country_code);
  const { addItemToServer, openDrawer } = useCartDrawerStore();

  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0];
  if (!selectedVariant) return null;

  const isExport = destinationCountry !== 'IN';
  const isBlockedInCountry =
    isExport &&
    (!product.isExportEligible ||
      product.restrictedCountryCodes.includes(destinationCountry));

  const availableQty = selectedVariant.batches.reduce((sum, b) => sum + b.available, 0);
  const activeBatch = selectedVariant.batches[0];
  const savingsPct =
    selectedVariant.mrpPaise > selectedVariant.salePricePaise
      ? Math.round(
          ((selectedVariant.mrpPaise - selectedVariant.salePricePaise) /
            selectedVariant.mrpPaise) *
            100,
        )
      : 0;

  async function handleQuickAdd() {
    if (!selectedVariant || isBlockedInCountry || availableQty <= 0) return;
    await addItemToServer({ variant_id: selectedVariant.id, sku: selectedVariant.sku, quantity: 1 });
    setJustAdded(true);
    openDrawer();
    setTimeout(() => setJustAdded(false), 1200);
  }

  return (
    <article className="group flex flex-col border border-frf-forest/12 bg-white transition-colors hover:border-frf-forest/30">
      {/* Unobstructed Crisp Studio Product Frame (No dark gradient or badge clutter) */}
      <Link
        href={`/products/${product.slug}?variant_sku=${encodeURIComponent(selectedVariant.sku)}`}
        className="relative block aspect-[4/5] overflow-hidden border-b border-frf-forest/10 bg-frf-cream-light"
      >
        <Image
          src={selectedVariant.imageUrl ?? product.imageUrls[0] ?? '/brand/banners/hero-banner.webp'}
          alt={product.title}
          fill
          quality={90}
          sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 24vw"
          className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
        />

        {/* Single quiet top-left tag only when discounted or trial */}
        {selectedVariant.isTrialSize ? (
          <span className="absolute left-2.5 top-2.5 bg-frf-terracotta px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white">
            Trial
          </span>
        ) : savingsPct > 0 ? (
          <span className="absolute left-2.5 top-2.5 bg-white/95 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-frf-forest">
            -{savingsPct}%
          </span>
        ) : null}
      </Link>

      {/* Clean Studio Metadata & Quick-Add Controls */}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-frf-forest/55">
          <span className="truncate">{product.villageOrigin}</span>
          {activeBatch && <span className="shrink-0">{activeBatch.batchCode}</span>}
        </div>

        <Link
          href={`/products/${product.slug}?variant_sku=${encodeURIComponent(selectedVariant.sku)}`}
          className="mt-1.5 font-heading text-[16px] font-bold leading-snug text-frf-forest transition-colors hover:text-frf-terracotta"
        >
          {product.title}
        </Link>

        <p className="mt-1 line-clamp-1 text-xs text-frf-forest/65">{product.subtitle}</p>

        {/* Sharp Inline Pack-Size Switcher */}
        {product.variants.length > 1 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {product.variants.map((v) => {
              const active = v.id === selectedVariant.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVariantId(v.id)}
                  className={`min-h-7 border px-2 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-frf-forest bg-frf-forest text-white'
                      : 'border-frf-forest/18 bg-white text-frf-forest/80 hover:border-frf-forest'
                  }`}
                >
                  {v.label
                    .replace(' (Leak-Proof)', '')
                    .replace(' Glass Jar', '')
                    .replace(' Export Food-Grade Tin', ' Tin')
                    .replace(' Trial', ' Trial')}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="mt-3 text-[11px] font-medium text-frf-forest/60">{selectedVariant.label}</p>
        )}

        {/* Price + Clean Full-Width Rectangular Quick-Add */}
        <div className="mt-auto pt-4">
          <div className="flex items-baseline justify-between gap-2 border-t border-frf-forest/10 pt-3">
            <div className="flex items-baseline gap-1.5">
              <span className="text-base font-bold tabular-nums text-frf-forest">
                {formatInrFromPaise(selectedVariant.salePricePaise)}
              </span>
              {savingsPct > 0 && (
                <span className="text-xs tabular-nums text-frf-forest/40 line-through">
                  {formatInrFromPaise(selectedVariant.mrpPaise)}
                </span>
              )}
            </div>
            <span className="text-[10px] text-frf-forest/50">
              {isExport ? 'Fri Export' : 'Incl. GST'}
            </span>
          </div>

          <button
            type="button"
            disabled={isBlockedInCountry || availableQty <= 0}
            onClick={handleQuickAdd}
            className="mt-2.5 flex min-h-11 w-full items-center justify-center gap-1.5 bg-frf-forest px-4 text-xs font-semibold uppercase tracking-[0.12em] text-white transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:bg-frf-forest/25"
          >
            {isBlockedInCountry ? (
              `Not available in ${destinationCountry}`
            ) : availableQty <= 0 ? (
              'Out of Stock'
            ) : justAdded ? (
              <>
                <Check className="h-3.5 w-3.5" /> Added to Bag
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" /> Add to Bag
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
