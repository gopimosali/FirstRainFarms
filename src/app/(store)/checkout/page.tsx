'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, Gift, Globe, Lock, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useCheckoutStore } from '@/stores/checkout-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export default function CheckoutPage() {
  const router = useRouter();
  const { items, has_hydrated, hydrateFromServer, gift_mode_draft, gift_message_draft, clearCartOnServer } =
    useCartDrawerStore();
  const { destination_country_code, delivery_pincode, setDeliveryLocation } =
    useDeliveryContextStore();
  const { idempotency_key, resetCheckout } = useCheckoutStore();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('Telangana');
  const [pincodeDraft, setPincodeDraft] = useState<string | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [quote, setQuote] = useState<{
    for_key: string;
    shipping_fee_paise: number;
    subtotal_paise: number;
    billable_weight_grams: number;
    free_shipping_threshold_paise?: number | null;
    carrier_label?: string | null;
    distance_km?: number | null;
    error?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastAutoFilledPinRef = useRef<string | null>(null);

  const isExport = destination_country_code !== 'IN';
  const pincode = pincodeDraft ?? (!isExport ? (delivery_pincode ?? '') : '');
  const normalizedDomesticPin = !isExport && /^\d{6}$/.test(pincode.trim()) ? pincode.trim() : '';
  const currentQuoteKey = `${destination_country_code}|${normalizedDomesticPin}`;
  const activeQuote = quote?.for_key === currentQuoteKey ? quote : null;
  const domesticPinIncomplete = !isExport && !normalizedDomesticPin;

  const subtotalPaise = useMemo(
    () => items.reduce((sum, i) => sum + i.unit_price_paise * i.quantity, 0),
    [items],
  );

  useEffect(() => {
    if (!has_hydrated) void hydrateFromServer();
  }, [has_hydrated, hydrateFromServer]);

  useEffect(() => {
    if (items.length === 0 || domesticPinIncomplete) return;
    const ctrl = new AbortController();
    fetch('/api/shipping/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destination_country_code,
        pincode: normalizedDomesticPin || undefined,
        items: items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })),
      }),
      signal: ctrl.signal,
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.serviceable) {
          setQuote({
            for_key: currentQuoteKey,
            shipping_fee_paise: data.shipping_fee_paise,
            subtotal_paise: data.subtotal_paise,
            billable_weight_grams: data.billable_weight_grams,
            free_shipping_threshold_paise:
              typeof data.free_shipping_threshold_paise === 'number'
                ? data.free_shipping_threshold_paise
                : null,
            carrier_label: data.carrier_label ?? null,
            distance_km: typeof data.distance_km === 'number' ? data.distance_km : null,
          });
          if (data.pincode_info && normalizedDomesticPin && lastAutoFilledPinRef.current !== normalizedDomesticPin) {
            lastAutoFilledPinRef.current = normalizedDomesticPin;
            setCity(data.pincode_info.city);
            setStateName(data.pincode_info.state);
          }
        } else {
          setQuote({
            for_key: currentQuoteKey,
            shipping_fee_paise: 0,
            subtotal_paise: subtotalPaise,
            billable_weight_grams: 0,
            error: data.error ?? 'Delivery is not available for this location.',
          });
        }
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setQuote({
          for_key: currentQuoteKey,
          shipping_fee_paise: 0,
          subtotal_paise: subtotalPaise,
          billable_weight_grams: 0,
          error: 'Could not verify delivery right now. Please check your connection and try again.',
        });
      });
    return () => ctrl.abort();
  }, [
    items,
    destination_country_code,
    normalizedDomesticPin,
    domesticPinIncomplete,
    currentQuoteKey,
    subtotalPaise,
  ]);

  async function loadRazorpayScript(): Promise<boolean> {
    if (window.Razorpay) return true;
    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (items.length === 0) return;

    const key = idempotency_key;
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/checkout/create-order', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotency_key: key,
          customer_name: customerName,
          customer_email: customerEmail || null,
          customer_phone: customerPhone,
          destination_country_code,
          shipping_address: {
            line1,
            line2: line2 || null,
            city,
            state: stateName,
            pincode,
          },
          coupon_code: couponCode.trim() || null,
          is_gift: gift_mode_draft,
          gift_message: gift_mode_draft ? gift_message_draft : null,
          items: items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })),
        }),
      });

      const data = (await res.json()) as {
        order_id?: string;
        order_number?: string;
        payment_status?: string;
        payment_mode?: 'RAZORPAY' | 'MANUAL_UPI' | 'WALLET';
        amount_due_paise?: number;
        currency?: string;
        razorpay_order_id?: string | null;
        razorpay_key_id?: string | null;
        error?: string;
      };

      if (!res.ok || !data.order_id) {
        // Refresh idempotency key on closed/server failures so retries don't collide with a FAILED order
        if (res.status === 409 || res.status >= 500) {
          resetCheckout();
        }
        setError(data.error ?? 'Unable to create order. Please review your details.');
        return;
      }

      // 100% wallet paid OR Manual UPI mode -> redirect straight to order payment/confirmation page
      if (
        data.payment_status === 'PAID' ||
        (data.amount_due_paise ?? 0) === 0 ||
        data.payment_mode === 'MANUAL_UPI'
      ) {
        await clearCartOnServer();
        resetCheckout();
        router.push(`/order-success/${data.order_id}`);
        return;
      }

      if (!data.razorpay_order_id || !data.razorpay_key_id) {
        setError('Payment gateway is not configured yet. Please try again shortly.');
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setError('Could not load Razorpay checkout. Please check your connection.');
        return;
      }

      const rzp = new window.Razorpay({
        key: data.razorpay_key_id,
        amount: data.amount_due_paise,
        currency: data.currency ?? 'INR',
        name: 'First Rain Farms',
        description: `Order ${data.order_number}`,
        order_id: data.razorpay_order_id,
        prefill: {
          name: customerName,
          email: customerEmail || undefined,
          contact: customerPhone,
        },
        theme: { color: '#1E3F32' },
        handler: async () => {
          await clearCartOnServer();
          resetCheckout();
          // Never trust browser redirect as payment truth — /order-success polls verified webhook DB status
          router.push(`/order-success/${data.order_id}`);
        },
      });
      rzp.open();
    } catch {
      setError('Network error while creating your order. Your card was not charged.');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="font-heading text-3xl font-bold text-frf-forest">Your cart is empty</h1>
        <p className="mt-2 text-sm text-frf-forest/75">
          Add fresh village harvests before checking out.
        </p>
        <Link
          href="/shop"
          className="mt-6 inline-flex min-h-12 items-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
        >
          Shop Village Harvests
        </Link>
      </div>
    );
  }

  const hasQuoteError = Boolean(activeQuote?.error);
  const hasVerifiedQuote = Boolean(activeQuote && !activeQuote.error && !domesticPinIncomplete);
  const shippingFee = hasVerifiedQuote ? activeQuote!.shipping_fee_paise : 0;
  const estTotal = subtotalPaise + shippingFee;
  const freeAboveForPin = hasVerifiedQuote
    ? (activeQuote!.free_shipping_threshold_paise ?? null)
    : null;
  const quotePendingOrBlocked = !hasVerifiedQuote;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
          Prepaid-Only Secure Checkout
        </p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-frf-forest">
          Complete Your Village Order
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {error && (
            <div className="flex items-start gap-2 rounded-2xl border border-frf-terracotta/40 bg-frf-terracotta/10 p-4 text-sm text-frf-terracotta">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Destination & Contact */}
          <div className="frf-paper-card space-y-4 rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-bold text-frf-forest">
                1. Contact &amp; Destination
              </h2>
              <select
                aria-label="Shipping country"
                value={destination_country_code}
                onChange={(e) => {
                  const nextCountry = e.target.value;
                  const validIndianPin = /^\d{6}$/.test(pincode.trim()) ? pincode.trim() : null;
                  setPincodeDraft(nextCountry === 'IN' ? null : '');
                  setDeliveryLocation({
                    destination_country_code: nextCountry,
                    delivery_pincode: nextCountry === 'IN' ? validIndianPin : null,
                  });
                }}
                className="min-h-10 max-w-full rounded-full border border-frf-forest/20 bg-white px-3 py-1.5 text-xs font-semibold text-frf-forest"
              >
                <option value="IN">India (Domestic)</option>
                <option value="US">United States (Weekly Export)</option>
                <option value="GB">United Kingdom (Weekly Export)</option>
                <option value="AE">UAE (Weekly Export)</option>
                <option value="CA">Canada (Weekly Export)</option>
                <option value="SG">Singapore (Weekly Export)</option>
              </select>
            </div>

            {isExport && (
              <p className="flex items-center gap-2 rounded-xl bg-frf-forest/5 px-3 py-2 text-xs text-frf-forest">
                <Globe className="h-4 w-4 shrink-0 text-frf-terracotta" />
                Zero-Rated LUT Export (0% GST). Joins Friday’s consolidated air shipment.
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                autoComplete="name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Full name"
                className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
              />
              <input
                required
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder={isExport ? '+1 555 123 4567' : '10-digit Indian mobile'}
                className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
              />
            </div>
            <input
              type="email"
              autoComplete="email"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="Email for GST invoice & tracking (optional)"
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
            />
          </div>

          {/* Shipping Address */}
          <div className="frf-paper-card space-y-4 rounded-3xl p-5 sm:p-6">
            <h2 className="font-heading text-lg font-bold text-frf-forest">2. Delivery Address</h2>
            <input
              required
              autoComplete="address-line1"
              value={line1}
              onChange={(e) => setLine1(e.target.value)}
              placeholder="House / Flat, Street, Locality"
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
            />
            <input
              autoComplete="address-line2"
              value={line2}
              onChange={(e) => setLine2(e.target.value)}
              placeholder="Apartment, landmark (optional)"
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                required
                inputMode={isExport ? 'text' : 'numeric'}
                autoComplete="postal-code"
                maxLength={isExport ? 12 : 6}
                value={pincode}
                onChange={(e) => setPincodeDraft(e.target.value)}
                placeholder={isExport ? 'ZIP / Postal code' : '6-digit PIN'}
                className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
              />
              <input
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City"
                className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
              />
              <input
                required
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="State / Province"
                className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
              />
            </div>
            {activeQuote?.error && (
              <p className="text-xs font-medium text-frf-terracotta">{activeQuote.error}</p>
            )}
            {domesticPinIncomplete && (
              <p className="text-xs text-frf-forest/65">
                Enter your 6-digit Indian PIN code to verify delivery and calculate exact km-based
                shipping.
              </p>
            )}
          </div>

          {/* Coupon */}
          <div className="frf-paper-card rounded-3xl p-6">
            <h2 className="font-heading text-base font-bold text-frf-forest">
              3. Promo Code (Optional)
            </h2>
            <input
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              placeholder="Enter coupon code"
              className="mt-3 h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm uppercase text-frf-forest focus:border-frf-terracotta focus:outline-none"
            />
          </div>
        </div>

        {/* Right Summary */}
        <div className="lg:col-span-5">
          <div className="frf-paper-card sticky top-24 rounded-3xl p-6">
            <h2 className="font-heading text-lg font-bold text-frf-forest">Order Summary</h2>
            <ul className="mt-4 divide-y divide-frf-forest/10 text-sm">
              {items.map((item) => (
                <li key={item.variant_id} className="flex justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-semibold text-frf-forest">{item.title}</p>
                    <p className="text-xs text-frf-forest/65">
                      {item.variant_label} × {item.quantity}
                    </p>
                  </div>
                  <p className="font-semibold tabular-nums text-frf-forest">
                    {formatInrFromPaise(item.unit_price_paise * item.quantity)}
                  </p>
                </li>
              ))}
            </ul>

            {gift_mode_draft && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-frf-ochre/15 px-3 py-1.5 text-xs font-semibold text-frf-forest">
                <Gift className="h-3.5 w-3.5 text-frf-terracotta" />
                Gift Mode active (prices hidden on printed packing slip)
              </p>
            )}

            <div className="mt-4 space-y-2 border-t border-frf-forest/10 pt-4 text-sm">
              <div className="flex justify-between">
                <span className="text-frf-forest/75">Subtotal</span>
                <span className="font-semibold tabular-nums">
                  {formatInrFromPaise(subtotalPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-frf-forest/75">
                  Shipping (
                  {domesticPinIncomplete
                    ? 'Enter 6-digit PIN'
                    : hasQuoteError
                      ? 'Not serviceable'
                      : isExport
                        ? 'Weekly Friday Air'
                        : activeQuote?.carrier_label
                          ? `${activeQuote.carrier_label}${activeQuote.distance_km != null ? ` · ${activeQuote.distance_km} km` : ''}`
                          : 'Calculating…'}
                  )
                </span>
                <span className="font-semibold tabular-nums">
                  {domesticPinIncomplete || hasQuoteError
                    ? '—'
                    : !hasVerifiedQuote
                      ? '…'
                      : shippingFee === 0
                        ? 'Free'
                        : formatInrFromPaise(shippingFee)}
                </span>
              </div>
              {!isExport &&
                hasVerifiedQuote &&
                shippingFee > 0 &&
                freeAboveForPin != null &&
                freeAboveForPin > subtotalPaise && (
                  <p className="text-[11px] text-frf-terracotta">
                    Add {formatInrFromPaise(freeAboveForPin - subtotalPaise)} more for free delivery
                    to {normalizedDomesticPin}.
                  </p>
                )}
              <div className="flex justify-between border-t border-frf-forest/10 pt-3 text-base font-bold text-frf-forest">
                <span>Total (Server-Verified)</span>
                <span className="font-heading text-xl tabular-nums">
                  {domesticPinIncomplete || hasQuoteError
                    ? '—'
                    : !hasVerifiedQuote
                      ? '…'
                      : formatInrFromPaise(estTotal)}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || quotePendingOrBlocked}
              className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-frf-forest px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:bg-frf-forest/35"
            >
              <Lock className="h-4 w-4" />
              {isSubmitting ? 'Reserving Fresh Batches…' : 'Place Prepaid Order (UPI)'}
            </button>

            <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-frf-forest/65">
              <ShieldCheck className="h-3.5 w-3.5 text-frf-sage" />
              Dynamic UPI QR · Any UPI App · Seller of Record: First Rain Farms
            </p>
          </div>
        </div>
      </form>
    </div>
  );
}
