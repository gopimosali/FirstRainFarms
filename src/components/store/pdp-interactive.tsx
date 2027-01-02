'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Globe,
  MapPin,
  MessageCircle,
  Package,
  QrCode,
  Share2,
  ShoppingBag,
} from 'lucide-react';
import { parseAsString, useQueryState } from 'nuqs';
import { useRef, useState } from 'react';
import { SeasonalInterestForm } from '@/components/store/seasonal-interest-form';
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
import { buildWhatsAppLink } from '@/lib/settings/payment-links';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

export function PdpInteractive({
  product,
  whatsappNumber,
}: {
  product: StorefrontProduct;
  whatsappNumber?: string;
}) {
  const [variantSku, setVariantSku] = useQueryState('variant_sku', parseAsString);
  const [justAdded, setJustAdded] = useState(false);
  const [pincodeInput, setPincodeInput] = useState('');
  const [pinMessage, setPinMessage] = useState<string | null>(null);
  const [pinServiceable, setPinServiceable] = useState<boolean | null>(null);
  const [checkingPin, setCheckingPin] = useState(false);
  const interestSectionRef = useRef<HTMLDivElement | null>(null);
  const interestNameInputRef = useRef<HTMLInputElement | null>(null);

  const { destination_country_code, delivery_pincode, setDeliveryLocation } =
    useDeliveryContextStore();
  const { addItemToServer, openDrawer } = useCartDrawerStore();

  const selectedVariant = getDefaultStorefrontVariant(product.variants, variantSku);

  if (!selectedVariant) return null;

  const activeBatch = selectedVariant.batches[0] ?? null;
  const isExport = destination_country_code !== 'IN';
  const isBlockedInCountry =
    isExport &&
    (selectedVariant.isMadeToOrder ||
      !product.isExportEligible ||
      product.restrictedCountryCodes.includes(destination_country_code));

  const savingsPaise = Math.max(0, selectedVariant.mrpPaise - selectedVariant.salePricePaise);
  const availableQty = getVariantAvailableQty(selectedVariant);
  const seasonal = evaluateSeasonalWindow(product);
  const isSeasonClosed = !seasonal.isOrderable;
  const isSelectedOutOfStock = isVariantOutOfStock(selectedVariant, isSeasonClosed);
  const isMtoPaused =
    Boolean(selectedVariant.isMadeToOrder) &&
    !isSeasonClosed &&
    !isBlockedInCountry &&
    availableQty <= 0;
  const showSeasonalInterest =
    seasonal.isSeasonal &&
    (isSeasonClosed || (!isMtoPaused && !isBlockedInCountry && availableQty <= 0));
  const selectedVariantLabel = formatCompactVariantLabel(selectedVariant.label);
  const mtoWhatsAppHref = whatsappNumber
    ? buildWhatsAppLink(
        whatsappNumber,
        `Namaste First Rain Farms! I'd like to order ${product.title} (${selectedVariantLabel}). Please let me know when it's back in stock.`,
      )
    : '/contact';

  function scrollToSeasonalInterest() {
    interestSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      interestNameInputRef.current?.focus();
    }, 250);
  }

  async function handleAddToCart() {
    if (!selectedVariant || isBlockedInCountry || isSeasonClosed || availableQty <= 0) return;
    await addItemToServer({ variant_id: selectedVariant.id, sku: selectedVariant.sku, quantity: 1 });
    setJustAdded(true);
    openDrawer();
    setTimeout(() => setJustAdded(false), 1200);
  }

  async function handlePinCheck(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = pincodeInput.trim();
    if (!/^[1-9][0-9]{5}$/.test(cleaned)) {
      setPinServiceable(false);
      setPinMessage('Enter a valid 6-digit Indian PIN code.');
      return;
    }
    setCheckingPin(true);
    try {
      const res = await fetch(
        `/api/shipping/pincode?pincode=${encodeURIComponent(cleaned)}&product_id=${encodeURIComponent(product.id)}`,
      );
      const data = (await res.json()) as {
        serviceable: boolean;
        city?: string;
        state?: string;
        eta_days?: string;
        local_fresh_ok?: boolean;
        carrier_label?: string;
        distance_km?: number | null;
        error?: string;
      };
      if (data.serviceable) {
        const requiresLocalFresh = selectedVariant?.shippingProfileCode === 'LOCAL_FRESH';
        if (requiresLocalFresh && !data.local_fresh_ok) {
          setPinServiceable(false);
          setPinMessage(
            `PIN ${cleaned} (${data.city}, ${data.state}) supports shelf-stable pantry items, but fresh local produce like this item isn't deliverable there yet.`,
          );
          return;
        }
        setDeliveryLocation({ destination_country_code: 'IN', delivery_pincode: cleaned });
        setPinServiceable(true);
        const carrierDetail = data.carrier_label
          ? ` · ${data.carrier_label}${typeof data.distance_km === 'number' ? ` (${data.distance_km} km)` : ''}`
          : '';
        setPinMessage(
          `Serviceable to ${data.city}, ${data.state} (${cleaned}) · Delivery in ${data.eta_days}${carrierDetail}${data.local_fresh_ok ? ' · Local Fresh OK' : ''}.`,
        );
      } else {
        setPinServiceable(false);
        setPinMessage(data.error ?? `PIN ${cleaned} is not yet serviceable.`);
      }
    } catch {
      setPinServiceable(false);
      setPinMessage('Unable to check PIN code right now. Please try again.');
    } finally {
      setCheckingPin(false);
    }
  }

  const shareText = encodeURIComponent(
    `${product.title} (${selectedVariantLabel}) from ${product.villageOrigin} on First Rain Farms: https://FirstRainFarms.com/products/${product.slug}?variant_sku=${selectedVariant.sku}`,
  );

  return (
    <div className="space-y-5">
      {/* Price Block */}
      <div className="flex flex-wrap items-baseline gap-3">
        <span className="font-heading text-3xl font-bold text-frf-forest">
          {formatInrFromPaise(selectedVariant.salePricePaise)}
        </span>
        {savingsPaise > 0 && (
          <>
            <span className="text-base text-frf-forest/45 line-through">
              {formatInrFromPaise(selectedVariant.mrpPaise)}
            </span>
            <span className="rounded-full bg-frf-terracotta/15 px-2.5 py-0.5 text-xs font-semibold text-frf-terracotta">
              Save {formatInrFromPaise(savingsPaise)}
            </span>
          </>
        )}
        <span className="text-xs text-frf-forest/65">
          {isExport ? '0% GST (Zero-Rated LUT Export)' : 'Inclusive of all Indian GST'}
        </span>
      </div>

      {/* Seasonal Harvest Window Banner */}
      {seasonal.isSeasonal && (
        <div
          className={`rounded-2xl border p-4 ${
            seasonal.status === 'IN_SEASON'
              ? 'border-frf-sage/40 bg-frf-cream/80'
              : 'border-frf-ochre/45 bg-frf-cream/90'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-forest">
              <Calendar className="h-4 w-4 text-frf-terracotta" />
              {seasonal.badgeLabel}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                seasonal.status === 'IN_SEASON'
                  ? 'bg-frf-forest text-frf-ochre'
                  : seasonal.status === 'UPCOMING'
                    ? 'bg-frf-terracotta/15 text-frf-terracotta'
                    : 'bg-frf-forest/10 text-frf-forest/75'
              }`}
            >
              {seasonal.status === 'IN_SEASON'
                ? 'In Season Now'
                : seasonal.status === 'UPCOMING'
                  ? seasonal.closedCtaLabel
                  : 'Season Ended'}
            </span>
          </div>
          {seasonal.statusMessage && (
            <p className="mt-2 text-xs leading-relaxed text-frf-forest/80">
              {seasonal.statusMessage}
            </p>
          )}
        </div>
      )}

      {/* Variant Chips (synced to ?variant_sku=... in snake_case) */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-frf-forest/70">
          Select Weight
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {product.variants.map((variant) => {
            const active = variant.id === selectedVariant.id;
            const outOfStock = isVariantOutOfStock(variant, isSeasonClosed);
            return (
              <button
                key={variant.id}
                type="button"
                onClick={() => setVariantSku(variant.sku)}
                className={`min-h-11 rounded-xl border px-4 py-2 text-left transition-all ${
                  active
                    ? 'border-frf-forest bg-frf-forest text-frf-cream shadow-sm'
                    : outOfStock
                      ? 'border-dashed border-frf-forest/20 bg-frf-cream/45 text-frf-forest/65 hover:border-frf-terracotta/60'
                      : 'border-frf-forest/20 bg-white/75 text-frf-forest hover:border-frf-terracotta'
                }`}
              >
                <span className="block text-xs font-bold">
                  {formatCompactVariantLabel(variant.label)}
                  {variant.isTrialSize && (
                    <span className={`ml-1.5 font-normal ${active ? 'text-frf-ochre' : 'text-frf-forest/65'}`}>
                      · Trial
                    </span>
                  )}
                  {outOfStock && (
                    <span
                      className={`ml-1.5 font-medium ${active ? 'text-frf-cream/85' : 'text-frf-terracotta'}`}
                    >
                      - {OUT_OF_STOCK_LABEL}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Concise variant-specific out-of-stock status */}
      {isSelectedOutOfStock && !isBlockedInCountry && (
        <p className="text-xs font-semibold text-frf-terracotta">
          {selectedVariantLabel} is out of stock.
        </p>
      )}

      {/* Primary CTAs — stacked full-width on mobile, side-by-side on sm+ */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
        {isMtoPaused ? (
          <a
            href={mtoWhatsAppHref}
            target={whatsappNumber ? '_blank' : undefined}
            rel={whatsappNumber ? 'noopener noreferrer' : undefined}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#1E5631] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-frf-forest sm:w-auto sm:flex-1"
          >
            <MessageCircle className="h-4 w-4 shrink-0" />
            {whatsappNumber ? 'WhatsApp Us' : 'Contact Us'}
          </a>
        ) : showSeasonalInterest ? (
          <button
            type="button"
            onClick={scrollToSeasonalInterest}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-frf-terracotta px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-frf-forest sm:w-auto sm:flex-1"
          >
            <Bell className="h-4 w-4 shrink-0" />
            {isSeasonClosed
              ? `Show Interest · ${seasonal.closedCtaLabel ?? 'Next Harvest'}`
              : 'Show Interest · Notify Next Batch'}
          </button>
        ) : (
          <button
            type="button"
            disabled={isBlockedInCountry || isSeasonClosed || availableQty <= 0}
            onClick={handleAddToCart}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-frf-forest px-6 py-3 text-sm font-semibold text-frf-cream shadow-sm transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:bg-frf-forest/35 sm:w-auto sm:flex-1"
          >
            {isSeasonClosed ? (
              <Calendar className="h-4 w-4 shrink-0" />
            ) : justAdded ? (
              <Check className="h-4 w-4 shrink-0" />
            ) : (
              <ShoppingBag className="h-4 w-4 shrink-0" />
            )}
            {isSeasonClosed
              ? (seasonal.closedCtaLabel ?? 'Out of Season')
              : isBlockedInCountry
                ? `Unavailable in ${destination_country_code}`
                : availableQty <= 0
                  ? OUT_OF_STOCK_LABEL
                  : justAdded
                    ? ADDED_TO_CART_LABEL
                    : ADD_TO_CART_LABEL}
          </button>
        )}

        <a
          href={`https://wa.me/?text=${shareText}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-frf-forest/25 bg-white/80 px-5 py-2.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta sm:w-auto sm:py-3.5"
        >
          <Share2 className="h-4 w-4 shrink-0" />
          Share on WhatsApp
        </a>
      </div>

      {/* Inline Seasonal Product Interest Form (Full Name + Email) */}
      {showSeasonalInterest && (
        <div id="seasonal-interest" ref={interestSectionRef} className="scroll-mt-24">
          <SeasonalInterestForm
            productId={product.id}
            productTitle={product.title}
            villageOrigin={product.villageOrigin}
            variantId={selectedVariant.id}
            variantLabel={selectedVariantLabel}
            seasonLabel={seasonal.badgeLabel}
            windowRangeLabel={seasonal.windowRangeLabel}
            seasonStatus={seasonal.status}
            source="pdp"
            nameInputRef={interestNameInputRef}
          />
        </div>
      )}

      {/* Delivery & Export Eligibility Card */}
      <div className="rounded-2xl border border-frf-forest/15 bg-white/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-frf-forest">
            {isExport ? (
              <>
                <Globe className="h-4 w-4 text-frf-terracotta" />
                International Weekly Dispatch ({destination_country_code})
              </>
            ) : (
              <>
                <MapPin className="h-4 w-4 text-frf-terracotta" />
                Delivering in India {delivery_pincode ? `(${delivery_pincode})` : ''}
              </>
            )}
          </span>

          {(product.isExportEligible || isExport) && (
            <select
              aria-label="Destination country"
              value={destination_country_code}
              onChange={(e) =>
                setDeliveryLocation({
                  destination_country_code: e.target.value,
                  delivery_pincode: e.target.value === 'IN' ? delivery_pincode : null,
                })
              }
              className="rounded-full border border-frf-forest/20 bg-frf-cream px-3 py-1 text-xs font-semibold text-frf-forest"
            >
              <option value="IN">India (INR)</option>
              <option value="US">United States (USD)</option>
              <option value="GB">United Kingdom (GBP)</option>
              <option value="AE">UAE (AED)</option>
              <option value="CA">Canada (CAD)</option>
              <option value="AU">Australia (AUD)</option>
            </select>
          )}
        </div>

        {isExport ? (
          isBlockedInCountry ? (
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-frf-terracotta/10 p-3 text-xs text-frf-terracotta">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Due to destination customs/biosecurity restrictions, this item cannot ship to{' '}
                <strong>{destination_country_code}</strong>. Switch to an eligible destination or
                explore export-cleared spices &amp; cold-pressed oils.
              </span>
            </div>
          ) : (
            <p className="mt-2.5 text-xs leading-relaxed text-frf-forest/75">
              Joins our <strong>Friday Weekly Consolidated Hub Dispatch</strong> (cutoff Wednesday
              23:59 IST). Requires minimum {product.minShippableDaysIntl} days remaining shelf life
              · Export HS: <code>{product.exportHsCode ?? selectedVariant.hsnCode}</code>.
            </p>
          )
        ) : (
          <form onSubmit={handlePinCheck} className="mt-3 flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={6}
              value={pincodeInput}
              onChange={(e) => setPincodeInput(e.target.value)}
              placeholder={delivery_pincode ?? 'Enter 6-digit PIN (e.g. 500081)'}
              className="min-h-11 min-w-0 flex-1 rounded-full border border-frf-forest/20 bg-frf-cream/60 px-4 py-2 text-xs text-frf-forest focus:border-frf-terracotta focus:outline-none"
            />
            <button
              type="submit"
              disabled={checkingPin}
              className="min-h-11 shrink-0 whitespace-nowrap rounded-full bg-frf-forest/10 px-4 py-2 text-xs font-semibold text-frf-forest hover:bg-frf-forest hover:text-frf-cream disabled:opacity-50"
            >
              {checkingPin ? 'Checking…' : 'Check PIN'}
            </button>
          </form>
        )}
        {pinMessage && !isExport && (
          <p
            className={`mt-2 flex items-center gap-1.5 text-xs ${
              pinServiceable ? 'text-frf-forest/85' : 'text-frf-terracotta'
            }`}
          >
            {pinServiceable ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-frf-sage" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 text-frf-terracotta" />
            )}
            {pinMessage}
          </p>
        )}
      </div>

      {/* Active Harvest Batch Traceability Card */}
      {activeBatch && (
        <div className="rounded-2xl border border-frf-sage/35 bg-frf-cream-dark/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-forest">
              <QrCode className="h-4 w-4 shrink-0 text-frf-terracotta" />
              Current Fresh Harvest Batch
            </span>
            <Link
              href={`/batch/${activeBatch.batchCode}`}
              className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap text-xs font-semibold text-frf-terracotta underline hover:text-frf-forest"
            >
              Inspect QR Batch →
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
            <div>
              <p className="text-frf-forest/60">Batch Code</p>
              <p className="font-mono font-bold text-frf-forest">{activeBatch.batchCode}</p>
            </div>
            <div>
              <p className="inline-flex items-center gap-1 text-frf-forest/60">
                <Calendar className="h-3 w-3" /> Harvested
              </p>
              <p className="font-semibold text-frf-forest">{activeBatch.harvestDate}</p>
            </div>
            <div>
              <p className="inline-flex items-center gap-1 text-frf-forest/60">
                <Package className="h-3 w-3" /> Best Before
              </p>
              <p className="font-semibold text-frf-forest">{activeBatch.expiryDate}</p>
            </div>
          </div>
        </div>
      )}

      {/* Sticky Bottom Mobile Buy Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-frf-forest/15 bg-frf-cream/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm lg:hidden">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-medium text-frf-forest/65">
            {selectedVariantLabel}
            {isSelectedOutOfStock && (
              <span className="ml-1 font-semibold text-frf-terracotta">
                - {OUT_OF_STOCK_LABEL}
              </span>
            )}
          </p>
          <p className="font-heading text-lg font-bold text-frf-forest">
            {formatInrFromPaise(selectedVariant.salePricePaise)}
          </p>
        </div>
        {isMtoPaused ? (
          <a
            href={mtoWhatsAppHref}
            target={whatsappNumber ? '_blank' : undefined}
            rel={whatsappNumber ? 'noopener noreferrer' : undefined}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-[#1E5631] px-5 py-2.5 text-xs font-semibold text-white hover:bg-frf-forest"
          >
            <MessageCircle className="h-4 w-4" />
            {whatsappNumber ? 'WhatsApp Us' : 'Contact Us'}
          </a>
        ) : showSeasonalInterest ? (
          <button
            type="button"
            onClick={scrollToSeasonalInterest}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-frf-terracotta px-5 py-2.5 text-xs font-semibold text-white hover:bg-frf-forest"
          >
            <Bell className="h-4 w-4" />
            Show Interest
          </button>
        ) : (
          <button
            type="button"
            disabled={isBlockedInCountry || isSeasonClosed || availableQty <= 0}
            onClick={handleAddToCart}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-frf-forest px-5 py-2.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta disabled:bg-frf-forest/35"
          >
            {isSeasonClosed ? (
              <Calendar className="h-4 w-4" />
            ) : justAdded ? (
              <Check className="h-4 w-4" />
            ) : (
              <ShoppingBag className="h-4 w-4" />
            )}
            {isSeasonClosed
              ? (seasonal.closedCtaLabel ?? 'Out of Season')
              : isBlockedInCountry
                ? `Unavailable in ${destination_country_code}`
                : availableQty <= 0
                  ? OUT_OF_STOCK_LABEL
                  : justAdded
                    ? ADDED_TO_CART_LABEL
                    : ADD_TO_CART_LABEL}
          </button>
        )}
      </div>
    </div>
  );
}
