'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Globe, MapPin, QrCode, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { type StorefrontProduct } from '@/lib/catalog/sample-catalog';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

export function ProductCard({ product }: { product: StorefrontProduct }) {
  const [selectedVariantId, setSelectedVariantId] = useState(product.variants[0]?.id ?? '');
  const destinationCountry = useDeliveryContextStore((s) => s.destination_country_code);
  const { items, setItems, openDrawer } = useCartDrawerStore();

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

  function handleQuickAdd() {
    if (!selectedVariant || isBlockedInCountry || availableQty <= 0) return;
    const existing = items.find((i) => i.variant_id === selectedVariant.id);
    if (existing) {
      setItems(
        items.map((i) =>
          i.variant_id === selectedVariant.id ? { ...i, quantity: i.quantity + 1 } : i,
        ),
      );
    } else {
      setItems([
        ...items,
        {
          variant_id: selectedVariant.id,
          product_slug: product.slug,
          title: product.title,
          variant_label: selectedVariant.label,
          sku: selectedVariant.sku,
          image_url: selectedVariant.imageUrl ?? product.imageUrls[0] ?? null,
          unit_price_paise: selectedVariant.salePricePaise,
          quantity: 1,
          is_export_eligible: product.isExportEligible,
        },
      ]);
    }
    openDrawer();
  }

  return (
    <article className="frf-paper-card group flex flex-col overflow-hidden rounded-3xl transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl">
      {/* 3:4 Native Editorial Portrait Image (zero crop loss, crisp WebP) */}
      <Link
        href={`/products/${product.slug}?variant_sku=${encodeURIComponent(selectedVariant.sku)}`}
        className="relative block aspect-[3/4] overflow-hidden bg-frf-cream-dark"
      >
        <Image
          src={selectedVariant.imageUrl ?? product.imageUrls[0] ?? '/brand/banners/hero-banner.webp'}
          alt={product.title}
          fill
          quality={90}
          sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 32vw"
          className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
        />

        {/* Subtle bottom-only edge gradient so bright branded labels stay 100% clear */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-frf-forest-deep/55 to-transparent" />

        {/* Top Badges */}
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-frf-cream/92 px-2.5 py-1 text-[11px] font-semibold text-frf-forest backdrop-blur-sm">
            <MapPin className="h-3 w-3 text-frf-terracotta" />
            {product.villageOrigin}
          </span>
          {selectedVariant.isTrialSize ? (
            <span className="rounded-full bg-frf-terracotta px-2.5 py-1 text-[11px] font-bold text-frf-cream shadow-sm">
              Trial Pack
            </span>
          ) : savingsPct > 0 ? (
            <span className="rounded-full bg-frf-forest/90 px-2.5 py-1 text-[11px] font-bold text-frf-ochre">
              Save {savingsPct}%
            </span>
          ) : null}
        </div>

        {/* Bottom Overlay: QR Batch + Export Ready */}
        <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 text-[11px] text-frf-cream">
          {activeBatch && (
            <span className="inline-flex items-center gap-1 rounded-full bg-frf-forest-deep/80 px-2.5 py-1 font-mono font-medium backdrop-blur-sm">
              <QrCode className="h-3 w-3 text-frf-ochre" />
              {activeBatch.batchCode}
            </span>
          )}
          {product.isExportEligible && !isBlockedInCountry && (
            <span className="inline-flex items-center gap-1 rounded-full bg-frf-forest-deep/80 px-2.5 py-1 font-medium backdrop-blur-sm">
              <Globe className="h-3 w-3 text-frf-ochre" />
              Export
            </span>
          )}
        </div>
      </Link>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-frf-terracotta">
          {product.categoryName}
        </p>

        <Link
          href={`/products/${product.slug}?variant_sku=${encodeURIComponent(selectedVariant.sku)}`}
          className="mt-1 font-heading text-lg font-bold leading-snug text-frf-forest transition-colors hover:text-frf-terracotta"
        >
          {product.title}
        </Link>

        <p className="mt-1.5 line-clamp-2 font-accent text-xs leading-relaxed text-frf-forest/75">
          {product.subtitle}
        </p>

        {/* Inline Variant Chips (Mobile-First 1-Tap Switcher) */}
        {product.variants.length > 1 ? (
          <div className="mt-3.5 flex flex-wrap gap-1.5">
            {product.variants.map((v) => {
              const active = v.id === selectedVariant.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVariantId(v.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-frf-forest bg-frf-forest text-frf-cream'
                      : 'border-frf-forest/20 bg-white/70 text-frf-forest/80 hover:border-frf-terracotta'
                  }`}
                >
                  {v.label.replace(' (Leak-Proof)', '').replace(' Glass Jar', '').replace(' Trial', ' Trial')}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="mt-3.5 text-xs font-medium text-frf-sage">{selectedVariant.label}</p>
        )}

        {/* Price + 44px Thumb-Friendly CTA */}
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-frf-forest/10 pt-4">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-heading text-xl font-bold tabular-nums text-frf-forest">
                {formatInrFromPaise(selectedVariant.salePricePaise)}
              </span>
              {savingsPct > 0 && (
                <span className="text-xs tabular-nums text-frf-forest/45 line-through">
                  {formatInrFromPaise(selectedVariant.mrpPaise)}
                </span>
              )}
            </div>
            <p className="text-[10px] text-frf-forest/60">
              {isExport ? 'Ships every Friday' : 'Price includes GST'}
            </p>
          </div>

          <button
            type="button"
            disabled={isBlockedInCountry || availableQty <= 0}
            onClick={handleQuickAdd}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-frf-forest px-4 text-xs font-semibold text-frf-cream shadow-sm transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:bg-frf-forest/30"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            {isBlockedInCountry
              ? `No ${destinationCountry}`
              : availableQty <= 0
                ? 'Sold Out'
                : 'Add'}
          </button>
        </div>
      </div>
    </article>
  );
}
