'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Gift, Minus, Plus, ShieldCheck, ShoppingBag, Trash2, X } from 'lucide-react';
import { getCopy } from '@/lib/i18n/translations';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

const FREE_DOMESTIC_SHIPPING_PAISE = 99900;
const MIN_EXPORT_ORDER_PAISE = 400000;

export function CartDrawer() {
  const {
    is_open,
    closeDrawer,
    items,
    setItems,
    gift_mode_draft,
    gift_message_draft,
    setGiftMode,
    getSubtotalPaise,
  } = useCartDrawerStore();
  const destinationCountry = useDeliveryContextStore((s) => s.destination_country_code);
  const language = useDeliveryContextStore((s) => s.language);
  const copy = getCopy(language);

  if (!is_open) return null;

  const isExport = destinationCountry !== 'IN';
  const subtotalPaise = getSubtotalPaise();
  const threshold = isExport ? MIN_EXPORT_ORDER_PAISE : FREE_DOMESTIC_SHIPPING_PAISE;
  const remainingPaise = Math.max(0, threshold - subtotalPaise);
  const progressPct = Math.min(100, Math.round((subtotalPaise / threshold) * 100));

  function updateQty(variantId: string, delta: number) {
    const next = items
      .map((i) => (i.variant_id === variantId ? { ...i, quantity: i.quantity + delta } : i))
      .filter((i) => i.quantity > 0);
    setItems(next);
  }

  function addTurmericTrial() {
    const skuId = '22222222-2222-4222-8222-222222222201';
    const existing = items.find((i) => i.variant_id === skuId);
    if (existing) {
      updateQty(skuId, 1);
      return;
    }
    setItems([
      ...items,
      {
        variant_id: skuId,
        product_slug: 'salem-heirloom-turmeric-powder',
        title: 'Salem Heirloom Turmeric Powder',
        variant_label: '100g Trial Pouch',
        sku: 'FRF-TUR-100G',
        image_url: '/brand/products/salem-turmeric.webp',
        unit_price_paise: 12900,
        quantity: 1,
        is_export_eligible: true,
      },
    ]);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-frf-forest/50 backdrop-blur-[2px]">
      <div className="fixed inset-0" onClick={closeDrawer} />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col bg-frf-cream shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-frf-forest/15 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-frf-terracotta" />
            <div>
              <h2 className="font-heading text-lg font-bold text-frf-forest">{copy.cart.title}</h2>
              <p className="text-[11px] text-frf-forest/65">
                {isExport ? `Weekly Export to ${destinationCountry}` : 'Pan-India Eco-Safe Delivery'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close cart drawer"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-frf-forest hover:bg-frf-forest/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Free Shipping / Export Minimum Progress Meter */}
        <div className="border-b border-frf-forest/10 bg-frf-cream-dark/65 px-5 py-3 text-xs">
          {isExport ? (
            <>
              <p className="font-medium text-frf-forest">
                {remainingPaise === 0
                  ? `Ready for Friday's consolidated flight to ${destinationCountry} (0% GST under LUT)`
                  : `Add ${formatInrFromPaise(remainingPaise)} more to meet the weekly export box minimum`}
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-frf-forest/15">
                <div
                  className="h-full rounded-full bg-frf-ochre transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </>
          ) : (
            <>
              <p className="font-medium text-frf-forest">
                {remainingPaise === 0
                  ? 'You unlocked Free Eco-Safe Shipping across India!'
                  : `Add ${formatInrFromPaise(remainingPaise)} more for Free Eco-Safe Shipping`}
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-frf-forest/15">
                <div
                  className="h-full rounded-full bg-frf-terracotta transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </>
          )}
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Image
                src="/brand/logos/logo-circular-icon.webp"
                alt="First Rain Farms"
                width={72}
                height={72}
                className="h-16 w-16 opacity-85"
              />
              <p className="mt-4 font-heading text-lg font-bold text-frf-forest">
                {copy.cart.emptyTitle}
              </p>
              <p className="mt-1.5 max-w-xs text-sm text-frf-forest/70">
                {copy.cart.emptyBody}
              </p>
              <Link
                href="/collections/all"
                onClick={closeDrawer}
                className="mt-5 inline-flex min-h-11 items-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
              >
                {copy.cart.emptyCta}
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <ul className="space-y-3">
                {items.map((item) => (
                  <li
                    key={item.variant_id}
                    className="frf-paper-card flex gap-3 rounded-2xl p-3"
                  >
                    <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-frf-cream-dark">
                      <Image
                        src={item.image_url ?? '/brand/banners/category-ghee-oils-spices.webp'}
                        alt={item.title}
                        fill
                        sizes="64px"
                        className="object-cover"
                      />
                    </div>
                    <div className="flex flex-1 flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            href={`/products/${item.product_slug}`}
                            onClick={closeDrawer}
                            className="font-heading text-sm font-bold leading-snug text-frf-forest hover:text-frf-terracotta"
                          >
                            {item.title}
                          </Link>
                          <p className="text-[11px] text-frf-forest/65">{item.variant_label}</p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${item.title}`}
                          onClick={() => updateQty(item.variant_id, -item.quantity)}
                          className="p-1 text-frf-forest/40 hover:text-frf-terracotta"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2 flex items-center justify-between">
                        <div className="inline-flex items-center rounded-full border border-frf-forest/20 bg-white">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() => updateQty(item.variant_id, -1)}
                            className="inline-flex h-8 w-8 items-center justify-center text-frf-forest hover:text-frf-terracotta"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-6 text-center text-xs font-bold tabular-nums text-frf-forest">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() => updateQty(item.variant_id, 1)}
                            className="inline-flex h-8 w-8 items-center justify-center text-frf-forest hover:text-frf-terracotta"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <p className="font-heading text-sm font-bold tabular-nums text-frf-forest">
                          {formatInrFromPaise(item.unit_price_paise * item.quantity)}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Trial Pack Cross-Sell */}
              {!isExport && remainingPaise > 0 && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-frf-terracotta/40 bg-frf-terracotta/5 p-3">
                  <div>
                    <p className="text-xs font-bold text-frf-forest">Try Salem Heirloom Turmeric</p>
                    <p className="text-[11px] text-frf-forest/70">100g Trial Pouch · ₹129</p>
                  </div>
                  <button
                    type="button"
                    onClick={addTurmericTrial}
                    className="rounded-full bg-frf-terracotta px-3.5 py-1.5 text-xs font-semibold text-frf-cream hover:bg-frf-forest"
                  >
                    + Add
                  </button>
                </div>
              )}

              {/* Gifting Mode Toggle */}
              <div className="rounded-2xl border border-frf-forest/15 bg-white/60 p-3.5">
                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-frf-forest">
                  <span className="inline-flex items-center gap-2">
                    <Gift className="h-4 w-4 text-frf-terracotta" />
                    {copy.cart.giftLabel}
                  </span>
                  <input
                    type="checkbox"
                    checked={gift_mode_draft}
                    onChange={(e) => setGiftMode(e.target.checked)}
                    className="h-4 w-4 accent-frf-forest"
                  />
                </label>
                {gift_mode_draft && (
                  <textarea
                    rows={2}
                    maxLength={250}
                    value={gift_message_draft}
                    onChange={(e) => setGiftMode(true, e.target.value)}
                    placeholder="Add a warm note for your printed village gift card..."
                    className="mt-2.5 w-full rounded-xl border border-frf-forest/20 bg-frf-cream/60 p-2.5 text-xs text-frf-forest focus:border-frf-terracotta focus:outline-none"
                  />
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Checkout CTA */}
        <div className="border-t border-frf-forest/15 bg-frf-cream-light px-5 py-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-frf-forest/75">
              Subtotal ({isExport ? '0% LUT Export' : 'incl. GST'})
            </span>
            <span className="font-heading text-xl font-bold tabular-nums text-frf-forest">
              {formatInrFromPaise(subtotalPaise)}
            </span>
          </div>

          <button
            type="button"
            disabled={items.length === 0}
            className="mt-3 flex min-h-12 w-full items-center justify-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream shadow-sm transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:bg-frf-forest/35"
          >
            {copy.cart.checkoutCta}
          </button>

          <p className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-frf-forest/65">
            <ShieldCheck className="h-3.5 w-3.5 text-frf-sage" />
            UPI · Cards · Wallet · 48h Freshness &amp; Safe-Delivery Promise
          </p>
        </div>
      </aside>
    </div>
  );
}
