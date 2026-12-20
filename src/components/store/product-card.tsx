'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Globe, MapPin, ShoppingBag } from 'lucide-react';
import { type StorefrontProduct } from '@/lib/catalog/sample-catalog';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

export function ProductCard({ product }: { product: StorefrontProduct }) {
  const destinationCountry = useDeliveryContextStore((s) => s.destination_country_code);
  const { items, setItems, openDrawer } = useCartDrawerStore();

  const defaultVariant = product.variants[0];
  if (!defaultVariant) return null;

  const hasTrial = product.variants.some((v) => v.isTrialSize);
  const isExport = destinationCountry !== 'IN';
  const isBlockedInCountry =
    isExport &&
    (!product.isExportEligible ||
      product.restrictedCountryCodes.includes(destinationCountry));

  const lowestPrice = Math.min(...product.variants.map((v) => v.salePricePaise));
  const totalAvailable = product.variants.reduce(
    (sum, v) => sum + v.batches.reduce((bs, b) => bs + b.available, 0),
    0,
  );

  function handleQuickAdd() {
    if (!defaultVariant || isBlockedInCountry || totalAvailable <= 0) return;
    const existing = items.find((i) => i.variant_id === defaultVariant.id);
    if (existing) {
      setItems(
        items.map((i) =>
          i.variant_id === defaultVariant.id ? { ...i, quantity: i.quantity + 1 } : i,
        ),
      );
    } else {
      setItems([
        ...items,
        {
          variant_id: defaultVariant.id,
          product_slug: product.slug,
          title: product.title,
          variant_label: defaultVariant.label,
          sku: defaultVariant.sku,
          image_url: defaultVariant.imageUrl ?? product.imageUrls[0] ?? null,
          unit_price_paise: defaultVariant.salePricePaise,
          quantity: 1,
          is_export_eligible: product.isExportEligible,
        },
      ]);
    }
    openDrawer();
  }

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-frf-forest/15 bg-white/75 shadow-sm transition-shadow hover:shadow-md">
      <Link
        href={`/products/${product.slug}?variant_sku=${encodeURIComponent(defaultVariant.sku)}`}
        className="relative block overflow-hidden"
      >
        <Image
          src={product.imageUrls[0] ?? '/brand/banners/category-ghee-oils-spices.webp'}
          alt={product.title}
          width={640}
          height={400}
          className="aspect-[16/10] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {hasTrial && (
            <span className="rounded-full bg-frf-terracotta px-2.5 py-0.5 text-[11px] font-semibold text-frf-cream">
              Trial Pack
            </span>
          )}
          {product.isExportEligible && !isBlockedInCountry && (
            <span className="inline-flex items-center gap-1 rounded-full bg-frf-forest/90 px-2.5 py-0.5 text-[11px] font-medium text-frf-cream">
              <Globe className="h-3 w-3 text-frf-ochre" />
              Export Ready
            </span>
          )}
        </div>
      </Link>

      <div className="flex flex-1 flex-col p-4">
        <p className="inline-flex items-center gap-1 text-[11px] font-medium text-frf-sage">
          <MapPin className="h-3 w-3" />
          {product.villageOrigin}, {product.stateOrigin}
        </p>

        <Link
          href={`/products/${product.slug}?variant_sku=${encodeURIComponent(defaultVariant.sku)}`}
          className="mt-1 font-heading text-base font-bold leading-snug text-frf-forest hover:text-frf-terracotta"
        >
          {product.title}
        </Link>

        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-frf-forest/70">
          {product.subtitle}
        </p>

        <div className="mt-auto flex items-end justify-between gap-2 pt-4">
          <div>
            <p className="text-[11px] text-frf-forest/60">
              {product.variants.length > 1 ? 'From' : defaultVariant.label}
            </p>
            <p className="font-heading text-lg font-bold text-frf-forest">
              {formatInrFromPaise(lowestPrice)}
            </p>
          </div>

          <button
            type="button"
            disabled={isBlockedInCountry || totalAvailable <= 0}
            onClick={handleQuickAdd}
            className="inline-flex items-center gap-1.5 rounded-full bg-frf-forest px-3.5 py-2 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:bg-frf-forest/30"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            {isBlockedInCountry
              ? `Restricted in ${destinationCountry}`
              : totalAvailable <= 0
                ? 'Sold Out'
                : 'Add'}
          </button>
        </div>
      </div>
    </article>
  );
}
