'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowRight, Loader2, Plus, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import type { HydratedCartItem } from '@/lib/cart/server';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

interface SharedCartViewProps {
  code: string;
  items: HydratedCartItem[];
  unavailableCount: number;
  subtotalPaise: number;
  destinationCountryCode: string;
}

export function SharedCartView({
  code,
  items,
  unavailableCount,
  subtotalPaise,
  destinationCountryCode,
}: SharedCartViewProps) {
  const router = useRouter();
  const setItems = useCartDrawerStore((s) => s.setItems);
  const setUpsells = useCartDrawerStore((s) => s.setUpsells);
  const hydrateFromServer = useCartDrawerStore((s) => s.hydrateFromServer);
  const setDeliveryLocation = useDeliveryContextStore((s) => s.setDeliveryLocation);
  const [applyingMode, setApplyingMode] = useState<'replace' | 'merge' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function applyCart(mode: 'replace' | 'merge') {
    setError(null);
    setApplyingMode(mode);
    try {
      const res = await fetch(`/api/cart/share/${encodeURIComponent(code)}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        items?: HydratedCartItem[];
        upsells?: Array<Omit<HydratedCartItem, 'quantity'>>;
        destination_country_code?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Could not load this shared cart right now.');
        setApplyingMode(null);
        return;
      }

      if (Array.isArray(data.items)) {
        setItems(data.items);
      }
      if (Array.isArray(data.upsells)) {
        setUpsells(data.upsells);
      }
      if (data.destination_country_code) {
        setDeliveryLocation({ destination_country_code: data.destination_country_code });
      }
      await hydrateFromServer({ force: true });
      router.push('/checkout');
    } catch {
      setError('Network error loading this shared cart. Please try again.');
      setApplyingMode(null);
    }
  }

  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:py-14">
      <div className="text-center">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
          <ShoppingBag className="h-3.5 w-3.5" />
          Shared Village Basket
        </p>
        <h1 className="mt-1.5 font-heading text-3xl font-bold text-frf-forest">
          Someone shared a First Rain Farms cart with you
        </h1>
        <p className="mt-2 text-sm text-frf-forest/75">
          Prices and farm stock below are verified live. Load this basket into your cart to check
          out right away.
        </p>
      </div>

      {unavailableCount > 0 && (
        <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            {unavailableCount} item{unavailableCount === 1 ? ' is' : 's are'} currently out of stock
            or outside the seasonal harvest window and {unavailableCount === 1 ? 'was' : 'were'}{' '}
            omitted.
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900"
        >
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <div className="frf-paper-card mt-6 rounded-3xl p-8 text-center">
          <p className="font-heading text-lg font-bold text-frf-forest">
            No items from this shared basket are currently in stock
          </p>
          <p className="mt-1.5 text-sm text-frf-forest/70">
            Explore fresh harvests currently available from our village farmers.
          </p>
          <Link
            href="/shop"
            className="mt-5 inline-flex min-h-12 items-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Browse Village Harvests
          </Link>
        </div>
      ) : (
        <div className="frf-paper-card mt-6 rounded-3xl p-5 sm:p-7">
          <ul className="divide-y divide-frf-forest/10">
            {items.map((item) => (
              <li key={item.variant_id} className="flex items-center gap-4 py-3.5 first:pt-0">
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-frf-cream-dark">
                  <Image
                    src={
                      item.image_url ??
                      'https://cdn.firstrainfarms.com/banners/category-ghee-oils-spices.webp'
                    }
                    alt={item.title}
                    fill
                    sizes="64px"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/products/${item.product_slug}`}
                    className="font-heading text-sm font-bold text-frf-forest hover:text-frf-terracotta"
                  >
                    {item.title}
                  </Link>
                  <p className="text-xs text-frf-forest/65">
                    {item.variant_label} × {item.quantity}
                  </p>
                </div>
                <p className="shrink-0 font-heading text-sm font-bold tabular-nums text-frf-forest">
                  {formatInrFromPaise(item.unit_price_paise * item.quantity)}
                </p>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-baseline justify-between border-t border-frf-forest/12 pt-4">
            <span className="text-sm text-frf-forest/75">
              Live Subtotal ({totalUnits} {totalUnits === 1 ? 'item' : 'items'} ·{' '}
              {destinationCountryCode === 'IN' ? 'India' : `Export to ${destinationCountryCode}`})
            </span>
            <span className="font-heading text-2xl font-bold tabular-nums text-frf-forest">
              {formatInrFromPaise(subtotalPaise)}
            </span>
          </div>

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              disabled={applyingMode !== null}
              onClick={() => void applyCart('replace')}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream transition hover:bg-frf-terracotta disabled:opacity-55"
            >
              {applyingMode === 'replace' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading Cart…</span>
                </>
              ) : (
                <>
                  <span>Load Cart &amp; Checkout</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <button
              type="button"
              disabled={applyingMode !== null}
              onClick={() => void applyCart('merge')}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-frf-forest/25 bg-white px-5 text-xs font-semibold text-frf-forest transition hover:border-frf-terracotta hover:text-frf-terracotta disabled:opacity-55"
            >
              {applyingMode === 'merge' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Adding…</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  <span>Add to My Current Cart</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
