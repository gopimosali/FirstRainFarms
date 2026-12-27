'use client';

import {
  ArrowRight,
  ExternalLink,
  Package,
  QrCode,
  RotateCcw,
  Search,
  Truck,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryStates } from 'nuqs';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { VillageHarvestShareCard } from '@/components/store/VillageHarvestShareCard';
import type { OrderShareContext } from '@/lib/brand/harvest-share';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { trackOrderQueryParsers } from '@/lib/url/query-params';

interface TrackedOrder {
  order_number: string;
  payment_status: string;
  fulfillment_status: string;
  return_claim_status: string;
  is_export: boolean;
  destination_country_code: string;
  grand_total_paise: number;
  created_at: string;
  paid_at: string | null;
  shipments: Array<{
    id: string;
    courierName: string | null;
    awbCode: string | null;
    status: string;
    trackingUrl: string | null;
    updatedAt: string;
  }>;
  items: Array<{
    productTitle: string;
    variantLabel: string;
    quantity: number;
    batchCode: string | null;
    isMadeToOrder: boolean;
    madeToOrderDispatchBy: string | null;
  }>;
  share_context?: OrderShareContext | null;
}

export function TrackOrderClient() {
  const router = useRouter();
  const [query, setQuery] = useQueryStates(trackOrderQueryParsers, {
    history: 'replace',
    shallow: true,
  });

  const [orderNumber, setOrderNumber] = useState(query.order_number);
  const [phone, setPhone] = useState(query.phone);
  const [batchCode, setBatchCode] = useState(query.batch_code);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracked, setTracked] = useState<TrackedOrder | null>(null);

  const lastFetchedKeyRef = useRef<string | null>(null);

  // Keep form inputs synced if URL query params change (e.g., browser back/forward)
  const [prevQuery, setPrevQuery] = useState({
    order_number: query.order_number,
    phone: query.phone,
    batch_code: query.batch_code,
  });
  if (
    prevQuery.order_number !== query.order_number ||
    prevQuery.phone !== query.phone ||
    prevQuery.batch_code !== query.batch_code
  ) {
    setPrevQuery({
      order_number: query.order_number,
      phone: query.phone,
      batch_code: query.batch_code,
    });
    setOrderNumber(query.order_number);
    setPhone(query.phone);
    setBatchCode(query.batch_code);
  }

  const fetchTrackedOrder = useCallback(async (orderNo: string, phoneNum: string) => {
    const cleanedOrder = orderNo.trim().toUpperCase();
    const cleanedPhone = phoneNum.replace(/[^\d]/g, '').slice(-10);
    if (cleanedOrder.length < 5 || cleanedPhone.length < 8) return;

    setError(null);
    setTracked(null);
    setLoading(true);
    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_number: cleanedOrder, phone: cleanedPhone }),
      });
      const json = (await res.json()) as { ok?: boolean; order?: TrackedOrder; error?: string };
      if (!res.ok || !json.ok || !json.order) {
        setError(json.error ?? 'Could not find a matching order.');
        return;
      }
      setTracked(json.order);
    } catch {
      setError('Network error while checking order status.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-restore order status on reload or direct link when query params are present
  useEffect(() => {
    if (query.mode !== 'order') return;
    const cleanedOrder = query.order_number.trim().toUpperCase();
    const cleanedPhone = query.phone.replace(/[^\d]/g, '').slice(-10);
    if (cleanedOrder.length < 5 || cleanedPhone.length < 8) return;

    const key = `${cleanedOrder}|${cleanedPhone}`;
    if (lastFetchedKeyRef.current === key) return;
    lastFetchedKeyRef.current = key;
    void fetchTrackedOrder(cleanedOrder, cleanedPhone);
  }, [query.mode, query.order_number, query.phone, fetchTrackedOrder]);

  async function handleTrackOrder(e: FormEvent) {
    e.preventDefault();
    const cleanedOrder = orderNumber.trim().toUpperCase();
    const cleanedPhone = phone.replace(/[^\d]/g, '').slice(-10);

    await setQuery({
      mode: 'order',
      order_number: cleanedOrder || null,
      phone: cleanedPhone || null,
      batch_code: null,
    });

    const key = `${cleanedOrder}|${cleanedPhone}`;
    lastFetchedKeyRef.current = key;
    await fetchTrackedOrder(cleanedOrder, cleanedPhone);
  }

  async function handleResetOrder() {
    lastFetchedKeyRef.current = null;
    setOrderNumber('');
    setPhone('');
    setTracked(null);
    setError(null);
    await setQuery({
      mode: 'order',
      order_number: null,
      phone: null,
    });
  }

  async function handleBatchLookup(e: FormEvent) {
    e.preventDefault();
    const cleaned = batchCode.trim().toUpperCase();
    if (!cleaned) return;
    await setQuery({
      mode: 'batch',
      batch_code: cleaned,
      order_number: null,
      phone: null,
    });
    router.push(`/batch/${encodeURIComponent(cleaned)}`);
  }

  const mode = query.mode;

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 lg:py-14">
      <div className="text-center">
        <p className="text-xs font-bold uppercase tracking-wider text-frf-terracotta">
          Live Status &amp; Origin Check
        </p>
        <h1 className="mt-1.5 font-heading text-3xl font-bold text-frf-forest sm:text-4xl">
          Track Your Order or Harvest Batch
        </h1>
        <p className="mt-2 text-sm text-frf-forest/75">
          Check real-time dispatch &amp; courier tracking, or look up the village origin batch code
          printed on your pack.
        </p>
      </div>

      {/* Mode Switcher (synced via ?mode=order | ?mode=batch) */}
      <div className="mt-7 grid grid-cols-2 gap-2 rounded-xl border border-frf-forest/12 bg-white p-1.5 shadow-2xs">
        <button
          type="button"
          onClick={() => {
            setError(null);
            void setQuery({ mode: 'order' });
          }}
          className={`flex min-h-11 items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
            mode === 'order'
              ? 'bg-frf-forest text-white'
              : 'text-frf-forest/75 hover:bg-frf-ivory'
          }`}
        >
          <Truck className="h-4 w-4" />
          Track Order
        </button>
        <button
          type="button"
          onClick={() => {
            setError(null);
            void setQuery({ mode: 'batch' });
          }}
          className={`flex min-h-11 items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
            mode === 'batch'
              ? 'bg-frf-forest text-white'
              : 'text-frf-forest/75 hover:bg-frf-ivory'
          }`}
        >
          <QrCode className="h-4 w-4" />
          Verify Batch Code
        </button>
      </div>

      <div className="mt-5 rounded-2xl border border-frf-forest/10 bg-white p-5 shadow-2xs sm:p-7">
        {mode === 'order' ? (
          <form onSubmit={handleTrackOrder} className="space-y-4">
            <label className="block">
              <span className="text-xs font-bold text-frf-forest">Order Number</span>
              <input
                required
                type="text"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="e.g. FRF-2026-000104"
                className="mt-1.5 h-11 w-full rounded-lg border border-frf-forest/20 bg-frf-ivory/60 px-3.5 font-mono text-sm uppercase text-frf-forest focus:border-frf-forest focus:bg-white focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold text-frf-forest">
                Mobile Number Used at Checkout
              </span>
              <input
                required
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="mt-1.5 h-11 w-full rounded-lg border border-frf-forest/20 bg-frf-ivory/60 px-3.5 text-sm text-frf-forest focus:border-frf-forest focus:bg-white focus:outline-none"
              />
            </label>

            {error && (
              <div className="rounded-lg border border-frf-terracotta/30 bg-frf-terracotta/10 px-3.5 py-2.5 text-xs font-medium text-frf-terracotta">
                {error}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={loading}
                className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-frf-forest px-5 text-sm font-bold text-white transition-colors hover:bg-frf-terracotta disabled:opacity-50"
              >
                <Search className="h-4 w-4" />
                {loading ? 'Checking Status…' : 'Check Order Status'}
              </button>
              {(tracked || query.order_number || query.phone) && (
                <button
                  type="button"
                  onClick={() => void handleResetOrder()}
                  aria-label="Clear tracking search"
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              )}
            </div>

            <p className="text-center text-xs text-frf-forest/65">
              Have an account?{' '}
              <Link href="/account" className="font-semibold text-frf-terracotta underline">
                Sign in to view all orders &amp; GST invoices
              </Link>
            </p>
          </form>
        ) : (
          <form onSubmit={handleBatchLookup} className="space-y-4">
            <label className="block">
              <span className="text-xs font-bold text-frf-forest">
                Batch Code Printed on Label
              </span>
              <input
                required
                type="text"
                value={batchCode}
                onChange={(e) => setBatchCode(e.target.value)}
                placeholder="e.g. FRF-AMBA-DRUM-261225-002"
                className="mt-1.5 h-11 w-full rounded-lg border border-frf-forest/20 bg-frf-ivory/60 px-3.5 font-mono text-sm uppercase text-frf-forest focus:border-frf-forest focus:bg-white focus:outline-none"
              />
            </label>

            <button
              type="submit"
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-frf-forest px-5 text-sm font-bold text-white transition-colors hover:bg-frf-terracotta"
            >
              View Harvest &amp; Village Record
              <ArrowRight className="h-4 w-4" />
            </button>

            <p className="border-t border-frf-forest/10 pt-3 text-center text-[11px] text-frf-forest/60">
              Find the batch code printed on your pack label or order confirmation.
            </p>
          </form>
        )}
      </div>

      {/* Tracked Order Result Card */}
      {tracked && (() => {
        const isCancelledOrExpired =
          tracked.fulfillment_status === 'CANCELLED' ||
          tracked.payment_status === 'EXPIRED' ||
          tracked.payment_status === 'FAILED';
        const paymentBadgeClass =
          tracked.payment_status === 'PAID'
            ? 'bg-emerald-50 text-emerald-800'
            : isCancelledOrExpired
              ? 'bg-rose-50 text-rose-700'
              : 'bg-amber-50 text-amber-800';
        const fulfillmentBadgeClass =
          tracked.fulfillment_status === 'CANCELLED'
            ? 'bg-rose-50 text-rose-700'
            : 'bg-frf-cream text-frf-forest';

        return (
        <div className="mt-6 rounded-2xl border border-frf-forest/12 bg-white p-5 shadow-2xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-frf-forest/10 pb-4">
            <div>
              <p className="font-mono text-xs font-bold text-frf-terracotta">
                {tracked.order_number}
              </p>
              <p className="mt-0.5 text-xs text-frf-forest/65">
                Placed {new Date(tracked.created_at).toLocaleDateString('en-IN')} ·{' '}
                {formatInrFromPaise(tracked.grand_total_paise)}
              </p>
            </div>
            <div className="flex gap-2 text-[11px] font-bold">
              <span className={`rounded-md px-2.5 py-1 ${paymentBadgeClass}`}>
                {tracked.payment_status}
              </span>
              <span className={`rounded-md px-2.5 py-1 ${fulfillmentBadgeClass}`}>
                {tracked.fulfillment_status}
              </span>
            </div>
          </div>

          {isCancelledOrExpired && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-xs text-rose-900">
              <strong>
                {tracked.fulfillment_status === 'CANCELLED'
                  ? 'This order was cancelled.'
                  : 'Payment for this order expired or failed.'}
              </strong>{' '}
              No payment is required and this order will not be dispatched. Please place a fresh
              order from our shop if you still need these items.
            </div>
          )}

          {tracked.shipments.length > 0 && (
            <div className="mt-4 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-frf-forest/60">
                Shipment Tracking
              </p>
              {tracked.shipments.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-frf-forest/10 bg-frf-ivory/70 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-frf-forest">
                      {s.courierName ?? 'First Rain Dispatch'} · {s.status}
                    </p>
                    {s.awbCode && (
                      <p className="font-mono text-[11px] text-frf-forest/65">AWB: {s.awbCode}</p>
                    )}
                  </div>
                  {s.trackingUrl && (
                    <a
                      href={s.trackingUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 font-bold text-frf-terracotta hover:text-frf-forest"
                    >
                      Live Courier Link
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-frf-forest/60">
              Packed Items &amp; Batches
            </p>
            {tracked.items.map((item, idx) => (
              <div
                key={`${item.batchCode ?? item.productTitle}-${idx}`}
                className="flex items-center justify-between gap-2 border-b border-frf-forest/8 py-2 text-xs last:border-b-0"
              >
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-frf-terracotta" />
                  <span>
                    <strong className="text-frf-forest">{item.productTitle}</strong> (
                    {item.variantLabel}) × {item.quantity}
                  </span>
                </div>
                {item.batchCode ? (
                  <Link
                    href={`/batch/${item.batchCode}`}
                    className="font-mono text-[11px] font-semibold text-frf-terracotta hover:underline"
                  >
                    {item.batchCode}
                  </Link>
                ) : isCancelledOrExpired ? (
                  <span className="text-right text-[11px] font-medium text-frf-forest/55">
                    Cancelled
                  </span>
                ) : (
                  <span className="text-right text-[11px] font-medium text-frf-terracotta">
                    {item.isMadeToOrder
                      ? `Freshly picked to order${item.madeToOrderDispatchBy ? ` · dispatches by ${item.madeToOrderDispatchBy}` : ''}`
                      : 'Batch pending'}
                  </span>
                )}
              </div>
            ))}
          </div>

          {!isCancelledOrExpired && tracked.share_context && (
            <div className="mt-5 border-t border-frf-forest/10 pt-5">
              <VillageHarvestShareCard share={tracked.share_context} variant="compact" />
            </div>
          )}
        </div>
        );
      })()}
    </div>
  );
}
