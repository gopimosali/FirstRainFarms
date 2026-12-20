'use client';

import { ShoppingBag, X } from 'lucide-react';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

const FREE_DOMESTIC_SHIPPING_PAISE = 99900;

export function CartDrawer() {
  const { is_open, closeDrawer, items, getSubtotalPaise } = useCartDrawerStore();
  const destinationCountry = useDeliveryContextStore((s) => s.destination_country_code);

  if (!is_open) return null;

  const subtotalPaise = getSubtotalPaise();
  const remainingPaise = Math.max(0, FREE_DOMESTIC_SHIPPING_PAISE - subtotalPaise);
  const progressPct = Math.min(100, Math.round((subtotalPaise / FREE_DOMESTIC_SHIPPING_PAISE) * 100));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-frf-forest/45 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-md flex-col bg-frf-cream shadow-2xl">
        <div className="flex items-center justify-between border-b border-frf-forest/15 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-frf-forest" />
            <h2 className="font-heading text-lg font-bold text-frf-forest">Your Farm Basket</h2>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close cart drawer"
            className="rounded-md p-1.5 text-frf-forest hover:bg-frf-forest/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Free Shipping / Export Progress Bar */}
        <div className="border-b border-frf-forest/10 bg-frf-cream-dark/60 px-5 py-3 text-xs">
          {destinationCountry === 'IN' ? (
            <>
              <p className="font-medium text-frf-forest">
                {remainingPaise === 0
                  ? 'You unlocked Free Eco-Safe Shipping across India!'
                  : `Add ${formatInrFromPaise(remainingPaise)} more for Free Eco-Safe Shipping`}
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-frf-forest/15">
                <div
                  className="h-full rounded-full bg-frf-terracotta transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </>
          ) : (
            <p className="font-medium text-frf-forest">
              Shipping to <strong>{destinationCountry}</strong> via Friday&apos;s Weekly
              Consolidated Hub Dispatch (0% GST under LUT).
            </p>
          )}
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto px-5 py-6">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="font-heading text-base font-bold text-frf-forest">
                Your farm basket is empty
              </p>
              <p className="mt-2 max-w-xs text-sm text-frf-forest/70">
                Explore small-batch A2 Bilona ghee, cold-pressed oils, heirloom spices, and village
                pickles.
              </p>
              <button
                type="button"
                onClick={closeDrawer}
                className="mt-5 rounded-full bg-frf-forest px-5 py-2.5 text-sm font-medium text-frf-cream hover:bg-frf-terracotta"
              >
                Explore Harvests
              </button>
            </div>
          ) : (
            <ul className="space-y-4">
              {items.map((item) => (
                <li
                  key={item.variant_id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-frf-forest/15 bg-white/70 p-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-frf-forest">{item.title}</p>
                    <p className="text-xs text-frf-forest/70">
                      {item.variant_label} · Qty {item.quantity}
                    </p>
                  </div>
                  <p className="text-sm font-bold text-frf-forest">
                    {formatInrFromPaise(item.unit_price_paise * item.quantity)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-frf-forest/15 bg-white/60 px-5 py-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-frf-forest/75">Subtotal (incl. GST)</span>
            <span className="font-heading text-base font-bold text-frf-forest">
              {formatInrFromPaise(subtotalPaise)}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-frf-forest/65">
            Prepaid only (UPI, Cards, Netbanking, First Rain Wallet) for safe glass-jar delivery.
          </p>
        </div>
      </div>
    </div>
  );
}
