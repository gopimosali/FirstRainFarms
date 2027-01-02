'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  Bell,
  Calendar,
  Check,
  Globe,
  MapPin,
  MessageCircle,
  QrCode,
  ShoppingBag,
  Sprout,
  Star,
} from 'lucide-react';
import { useState } from 'react';
import { SeasonalInterestModal } from '@/components/store/seasonal-interest-form';
import {
  ADD_TO_CART_LABEL,
  ADDED_TO_CART_LABEL,
  OUT_OF_STOCK_LABEL,
  formatCompactVariantLabel,
  getDefaultStorefrontVariant,
  getVariantAvailableQty,
  isVariantOutOfStock,
} from '@/lib/catalog/availability';
import { evaluateSeasonalWindow } from '@/lib/catalog/seasonal';
import { type StorefrontProduct } from '@/lib/catalog/types';
import type { SeasonalInterestSource } from '@/lib/seasonal-interest/validation';
import { buildWhatsAppLink } from '@/lib/settings/payment-links';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

export function ProductCard({
  product,
  layout = 'grid',
  priority = false,
  whatsappNumber,
  interestSource = 'product_card',
}: {
  product: StorefrontProduct;
  layout?: 'grid' | 'list';
  priority?: boolean;
  whatsappNumber?: string;
  interestSource?: SeasonalInterestSource;
}) {
  const defaultVariant = getDefaultStorefrontVariant(product.variants);
  const [selectedVariantId, setSelectedVariantId] = useState(defaultVariant?.id ?? '');
  const [justAdded, setJustAdded] = useState(false);
  const [interestModalOpen, setInterestModalOpen] = useState(false);
  const destinationCountry = useDeliveryContextStore((s) => s.destination_country_code);
  const { addItemToServer, openDrawer } = useCartDrawerStore();

  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? defaultVariant;
  if (!selectedVariant) return null;

  const isExport = destinationCountry !== 'IN';
  const isBlockedInCountry =
    isExport &&
    (selectedVariant.isMadeToOrder ||
      !product.isExportEligible ||
      product.restrictedCountryCodes.includes(destinationCountry));

  const availableQty = getVariantAvailableQty(selectedVariant);
  const seasonal = evaluateSeasonalWindow(product);
  const isSeasonClosed = !seasonal.isOrderable;
  const isSelectedOutOfStock = isVariantOutOfStock(selectedVariant, isSeasonClosed);
  const isMtoPaused =
    Boolean(selectedVariant.isMadeToOrder) &&
    !isSeasonClosed &&
    !isBlockedInCountry &&
    availableQty <= 0;
  const canShowSeasonalInterest =
    seasonal.isSeasonal &&
    (isSeasonClosed || (!isMtoPaused && !isBlockedInCountry && availableQty <= 0));
  const selectedVariantLabel = formatCompactVariantLabel(selectedVariant.label);
  const mtoWhatsAppHref = whatsappNumber
    ? buildWhatsAppLink(
        whatsappNumber,
        `Namaste First Rain Farms! I'd like to order ${product.title} (${selectedVariantLabel}). Please let me know when it's back in stock.`,
      )
    : '/contact';
  const activeBatch = selectedVariant.batches[0];
  const savingsPaise = Math.max(0, selectedVariant.mrpPaise - selectedVariant.salePricePaise);
  const savingsPct =
    selectedVariant.mrpPaise > selectedVariant.salePricePaise
      ? Math.round((savingsPaise / selectedVariant.mrpPaise) * 100)
      : 0;

  async function handleQuickAdd() {
    if (!selectedVariant || isBlockedInCountry || isSeasonClosed || availableQty <= 0) return;
    await addItemToServer({ variant_id: selectedVariant.id, sku: selectedVariant.sku, quantity: 1 });
    setJustAdded(true);
    openDrawer();
    setTimeout(() => setJustAdded(false), 1200);
  }

  if (layout === 'list') {
    return (
      <article className="group flex flex-col gap-4 overflow-hidden rounded-xl border border-frf-forest/10 bg-white p-3.5 shadow-[0_2px_8px_rgba(30,63,50,0.04)] transition-all hover:border-frf-forest/25 hover:shadow-md sm:flex-row sm:items-center sm:p-4">
        <Link
          href={`/products/${product.slug}?variant_sku=${encodeURIComponent(selectedVariant.sku)}`}
          className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-lg border border-frf-forest/10 bg-frf-cream/50 sm:w-40"
        >
          <Image
            src={selectedVariant.imageUrl ?? product.imageUrls[0] ?? 'https://cdn.firstrainfarms.com/banners/hero-banner.webp'}
            alt={product.title}
            fill
            priority={priority}
            quality={90}
            sizes="(max-width: 640px) 92vw, 180px"
            className="object-cover object-center transition-transform duration-500 group-hover:scale-[1.03]"
          />
          {isSelectedOutOfStock ? (
            <span className="absolute left-2 top-2 rounded-md bg-frf-cream/95 px-2 py-0.5 text-[10px] font-bold text-frf-terracotta shadow-xs backdrop-blur-xs">
              {OUT_OF_STOCK_LABEL}
            </span>
          ) : savingsPct > 0 ? (
            <span className="absolute left-2 top-2 rounded-md bg-frf-terracotta px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
              {savingsPct}% OFF
            </span>
          ) : selectedVariant.isMadeToOrder ? (
            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-frf-forest/90 px-2 py-0.5 text-[10px] font-semibold text-frf-cream shadow-xs backdrop-blur-xs">
              <Sprout className="h-2.5 w-2.5 text-frf-ochre" />
              Freshly Picked
            </span>
          ) : null}
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 font-medium text-frf-forest/65">
              <MapPin className="h-3 w-3 text-frf-terracotta" />
              {product.villageOrigin}
            </span>
            {product.ratingSummary && product.ratingSummary.reviewCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded bg-frf-cream px-1.5 py-0.5 text-[10px] font-bold text-frf-forest">
                <Star className="h-2.5 w-2.5 fill-frf-ochre text-frf-ochre" />
                {product.ratingSummary.averageRating.toFixed(1)} ({product.ratingSummary.reviewCount})
              </span>
            )}
            {seasonal.isSeasonal && seasonal.badgeLabel && (
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  seasonal.status === 'IN_SEASON'
                    ? 'bg-frf-forest text-frf-ochre'
                    : 'bg-frf-ochre/20 text-frf-forest'
                }`}
              >
                <Calendar className="h-2.5 w-2.5" />
                {seasonal.badgeLabel}
              </span>
            )}
            {product.isExportEligible && (
              <span className="inline-flex items-center gap-1 rounded bg-frf-cream px-1.5 py-0.5 text-[10px] font-semibold text-frf-forest">
                <Globe className="h-2.5 w-2.5 text-frf-terracotta" />
                Export Ready
              </span>
            )}
            {activeBatch && (
              <Link
                href={`/batch/${activeBatch.batchCode}`}
                className="-my-1.5 inline-flex min-h-9 items-center gap-1 py-1 font-mono text-[10px] font-semibold text-frf-sage hover:text-frf-terracotta"
              >
                <QrCode className="h-3 w-3" />
                {activeBatch.batchCode}
              </Link>
            )}
          </div>

          <Link
            href={`/products/${product.slug}?variant_sku=${encodeURIComponent(selectedVariant.sku)}`}
            className="mt-1 block font-heading text-lg font-bold text-frf-forest hover:text-frf-terracotta"
          >
            {product.title}
          </Link>
          <p className="mt-1 line-clamp-2 text-xs text-frf-forest/70">{product.subtitle}</p>

          {product.variants.length > 1 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {product.variants.map((v) => {
                const active = v.id === selectedVariant.id;
                const outOfStock = isVariantOutOfStock(v, isSeasonClosed);
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVariantId(v.id)}
                    className={`min-h-10 min-w-11 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-frf-forest bg-frf-forest text-white'
                        : outOfStock
                          ? 'border-dashed border-frf-forest/20 bg-frf-cream/45 text-frf-forest/65 hover:border-frf-terracotta/60'
                          : 'border-frf-forest/15 bg-frf-ivory/70 text-frf-forest hover:border-frf-terracotta'
                    }`}
                  >
                    {formatCompactVariantLabel(v.label)}
                    {outOfStock && (
                      <span
                        className={`ml-1 font-medium ${active ? 'text-white/85' : 'text-frf-terracotta'}`}
                      >
                        - {OUT_OF_STOCK_LABEL}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="mt-2 text-xs font-medium text-frf-forest/65">
              {selectedVariantLabel}
              {isSelectedOutOfStock && (
                <span className="ml-1.5 font-semibold text-frf-terracotta">
                  - {OUT_OF_STOCK_LABEL}
                </span>
              )}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-frf-forest/10 pt-3 sm:w-44 sm:flex-col sm:items-end sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
          <div className="sm:text-right">
            <div className="flex items-baseline gap-1.5 sm:justify-end">
              <span className="text-lg font-bold tabular-nums text-frf-forest">
                {formatInrFromPaise(selectedVariant.salePricePaise)}
              </span>
              {savingsPaise > 0 && (
                <span className="text-xs tabular-nums text-frf-forest/45 line-through">
                  {formatInrFromPaise(selectedVariant.mrpPaise)}
                </span>
              )}
            </div>
            {savingsPaise > 0 && (
              <span className="inline-block rounded bg-frf-sage/12 px-1.5 py-0.5 text-[10px] font-bold text-frf-sage">
                Save {formatInrFromPaise(savingsPaise)}
              </span>
            )}
          </div>

          {isMtoPaused ? (
            <a
              href={mtoWhatsAppHref}
              target={whatsappNumber ? '_blank' : undefined}
              rel={whatsappNumber ? 'noopener noreferrer' : undefined}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-[#1E5631] px-4 text-xs font-bold text-white transition-colors hover:bg-frf-forest sm:w-full"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              {whatsappNumber ? 'WhatsApp Us' : 'Contact Us'}
            </a>
          ) : canShowSeasonalInterest ? (
            <button
              type="button"
              onClick={() => setInterestModalOpen(true)}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-frf-terracotta/40 bg-frf-cream px-4 text-xs font-bold text-frf-forest transition-colors hover:border-frf-forest hover:bg-frf-forest hover:text-frf-cream sm:w-full"
            >
              <Bell className="h-3.5 w-3.5 shrink-0 text-frf-terracotta" />
              Show Interest
            </button>
          ) : (
            <button
              type="button"
              disabled={isBlockedInCountry || isSeasonClosed || availableQty <= 0}
              onClick={handleQuickAdd}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-bold text-white transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:bg-frf-forest/30 sm:w-full"
            >
              {isSeasonClosed ? (
                <>
                  <Calendar className="h-3.5 w-3.5" />
                  {seasonal.closedCtaLabel ?? 'Out of Season'}
                </>
              ) : isBlockedInCountry ? (
                `Unavailable in ${destinationCountry}`
              ) : availableQty <= 0 ? (
                OUT_OF_STOCK_LABEL
              ) : justAdded ? (
                <>
                  <Check className="h-3.5 w-3.5" /> {ADDED_TO_CART_LABEL}
                </>
              ) : (
                <>
                  <ShoppingBag className="h-3.5 w-3.5" /> {ADD_TO_CART_LABEL}
                </>
              )}
            </button>
          )}
        </div>
        <SeasonalInterestModal
          open={interestModalOpen}
          onClose={() => setInterestModalOpen(false)}
          productId={product.id}
          productTitle={product.title}
          villageOrigin={product.villageOrigin}
          variantId={selectedVariant.id}
          variantLabel={selectedVariantLabel}
          seasonLabel={seasonal.badgeLabel}
          windowRangeLabel={seasonal.windowRangeLabel}
          seasonStatus={seasonal.status}
          source={interestSource}
        />
      </article>
    );
  }

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-frf-forest/10 bg-white shadow-[0_2px_8px_rgba(30,63,50,0.04)] transition-all duration-200 hover:border-frf-forest/25 hover:shadow-[0_10px_24px_rgba(30,63,50,0.09)]">
      {/* Full-Bleed Editorial 4:3 Product Image */}
      <Link
        href={`/products/${product.slug}?variant_sku=${encodeURIComponent(selectedVariant.sku)}`}
        className="relative block aspect-[4/3] overflow-hidden border-b border-frf-forest/8 bg-frf-cream/50"
      >
        <Image
          src={selectedVariant.imageUrl ?? product.imageUrls[0] ?? 'https://cdn.firstrainfarms.com/banners/hero-banner.webp'}
          alt={product.title}
          fill
          priority={priority}
          quality={90}
          sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 33vw"
          className="object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />

        {/* Top E-Commerce Conversion Badges */}
        <div className="absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-2">
          {seasonal.isSeasonal ? (
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold shadow-xs backdrop-blur-xs ${
                seasonal.status === 'IN_SEASON'
                  ? 'bg-frf-forest/95 text-frf-ochre'
                  : 'bg-frf-cream/95 text-frf-forest'
              }`}
            >
              <Calendar className="h-3 w-3 shrink-0 text-frf-terracotta" />
              {seasonal.status === 'IN_SEASON'
                ? 'In Season'
                : seasonal.closedCtaLabel ?? 'Seasonal'}
            </span>
          ) : isSelectedOutOfStock ? (
            <span className="rounded-md bg-frf-cream/95 px-2 py-1 text-[10px] font-bold text-frf-terracotta shadow-xs backdrop-blur-xs">
              {OUT_OF_STOCK_LABEL}
            </span>
          ) : selectedVariant.isTrialSize ? (
            <span className="rounded-md bg-frf-forest px-2 py-1 text-[11px] font-bold text-white shadow-xs">
              Trial Pack
            </span>
          ) : savingsPct > 0 ? (
            <span className="rounded-md bg-frf-terracotta px-2 py-1 text-[11px] font-bold text-white shadow-xs">
              {savingsPct}% OFF
            </span>
          ) : selectedVariant.isMadeToOrder ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-frf-forest/90 px-2 py-1 text-[10px] font-semibold text-frf-cream shadow-xs backdrop-blur-xs">
              <Sprout className="h-3 w-3 text-frf-ochre" />
              Freshly Picked
            </span>
          ) : (
            <span />
          )}

          {product.isExportEligible && !isBlockedInCountry && (
            <span className="inline-flex items-center gap-1 rounded-md bg-white/95 px-2 py-1 text-[10px] font-semibold text-frf-forest shadow-xs">
              <Globe className="h-3 w-3 text-frf-terracotta" />
              Export
            </span>
          )}
        </div>
      </Link>

      {/* Rich E-Commerce Product Info */}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 truncate font-medium text-frf-forest/65">
            <MapPin className="h-3 w-3 shrink-0 text-frf-terracotta" />
            {product.villageOrigin}
          </span>
          {product.ratingSummary && product.ratingSummary.reviewCount > 0 && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-frf-cream px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-frf-forest">
              <Star className="h-2.5 w-2.5 fill-frf-ochre text-frf-ochre" />
              {product.ratingSummary.averageRating.toFixed(1)}
              <span className="font-normal text-frf-forest/60">
                ({product.ratingSummary.reviewCount})
              </span>
            </span>
          )}
        </div>

        <Link
          href={`/products/${product.slug}?variant_sku=${encodeURIComponent(selectedVariant.sku)}`}
          className="mt-1.5 font-heading text-[16px] font-bold leading-snug text-frf-forest transition-colors hover:text-frf-terracotta"
        >
          {product.title}
        </Link>

        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-frf-forest/70">
          {product.subtitle}
        </p>

        {seasonal.isSeasonal && seasonal.badgeLabel && (
          <div className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-frf-cream px-2.5 py-0.5 text-[10px] font-semibold text-frf-forest">
            <Calendar className="h-3 w-3 text-frf-terracotta" />
            <span>{seasonal.badgeLabel}</span>
          </div>
        )}

        {activeBatch && (
          <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-frf-sage">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-frf-sage" />
            <span className="font-medium">Fresh Batch</span>
            <span className="text-frf-forest/30">·</span>
            <Link
              href={`/batch/${activeBatch.batchCode}`}
              className="-my-1.5 inline-flex min-h-9 items-center gap-1 py-1 font-mono text-[10px] font-semibold text-frf-forest/70 hover:text-frf-terracotta"
            >
              <QrCode className="h-3 w-3" />
              {activeBatch.batchCode}
            </Link>
          </div>
        )}

        {product.variants.length > 1 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {product.variants.map((v) => {
              const active = v.id === selectedVariant.id;
              const outOfStock = isVariantOutOfStock(v, isSeasonClosed);
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVariantId(v.id)}
                  className={`min-h-10 min-w-11 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-frf-forest bg-frf-forest text-white'
                      : outOfStock
                        ? 'border-dashed border-frf-forest/20 bg-frf-cream/45 text-frf-forest/65 hover:border-frf-terracotta/60'
                        : 'border-frf-forest/15 bg-frf-ivory/70 text-frf-forest hover:border-frf-terracotta'
                  }`}
                >
                  {formatCompactVariantLabel(v.label)}
                  {outOfStock && (
                    <span
                      className={`ml-1 font-medium ${active ? 'text-white/85' : 'text-frf-terracotta'}`}
                    >
                      - {OUT_OF_STOCK_LABEL}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="mt-3 text-xs font-medium text-frf-forest/65">
            {selectedVariantLabel}
            {isSelectedOutOfStock && (
              <span className="ml-1.5 font-semibold text-frf-terracotta">
                - {OUT_OF_STOCK_LABEL}
              </span>
            )}
          </p>
        )}

        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-2 border-t border-frf-forest/10 pt-3">
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-bold tabular-nums text-frf-forest">
                {formatInrFromPaise(selectedVariant.salePricePaise)}
              </span>
              {savingsPaise > 0 && (
                <span className="text-xs tabular-nums text-frf-forest/45 line-through">
                  {formatInrFromPaise(selectedVariant.mrpPaise)}
                </span>
              )}
            </div>
            {savingsPaise > 0 ? (
              <span className="rounded-md bg-frf-sage/12 px-2 py-0.5 text-[10px] font-bold text-frf-sage">
                Save {formatInrFromPaise(savingsPaise)}
              </span>
            ) : (
              <span className="text-[10px] text-frf-forest/55">Incl. GST</span>
            )}
          </div>

          {isMtoPaused ? (
            <a
              href={mtoWhatsAppHref}
              target={whatsappNumber ? '_blank' : undefined}
              rel={whatsappNumber ? 'noopener noreferrer' : undefined}
              className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#1E5631] px-4 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-frf-forest"
            >
              <MessageCircle className="h-4 w-4" />
              {whatsappNumber ? 'WhatsApp Us' : 'Contact Us'}
            </a>
          ) : canShowSeasonalInterest ? (
            <button
              type="button"
              onClick={() => setInterestModalOpen(true)}
              className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-frf-terracotta/40 bg-frf-cream px-4 text-xs font-bold text-frf-forest shadow-2xs transition-colors hover:border-frf-forest hover:bg-frf-forest hover:text-frf-cream"
            >
              <Bell className="h-4 w-4 shrink-0 text-frf-terracotta" />
              {isSeasonClosed
                ? `Show Interest · ${seasonal.closedCtaLabel ?? 'Next Season'}`
                : 'Show Interest · Notify Next Batch'}
            </button>
          ) : (
            <button
              type="button"
              disabled={isBlockedInCountry || isSeasonClosed || availableQty <= 0}
              onClick={handleQuickAdd}
              className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-frf-forest px-4 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:bg-frf-forest/30"
            >
              {isSeasonClosed ? (
                <>
                  <Calendar className="h-4 w-4" />
                  {seasonal.closedCtaLabel ?? 'Out of Season'}
                </>
              ) : isBlockedInCountry ? (
                `Unavailable in ${destinationCountry}`
              ) : availableQty <= 0 ? (
                OUT_OF_STOCK_LABEL
              ) : justAdded ? (
                <>
                  <Check className="h-4 w-4" /> {ADDED_TO_CART_LABEL}
                </>
              ) : (
                <>
                  <ShoppingBag className="h-4 w-4" />
                  {ADD_TO_CART_LABEL}
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <SeasonalInterestModal
        open={interestModalOpen}
        onClose={() => setInterestModalOpen(false)}
        productId={product.id}
        productTitle={product.title}
        villageOrigin={product.villageOrigin}
        variantId={selectedVariant.id}
        variantLabel={selectedVariant.label}
        seasonLabel={seasonal.badgeLabel}
        windowRangeLabel={seasonal.windowRangeLabel}
        seasonStatus={seasonal.status}
        source={interestSource}
      />
    </article>
  );
}
