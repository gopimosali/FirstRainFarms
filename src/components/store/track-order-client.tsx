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
import { canShowOrderSharePrompt, type OrderShareContext } from '@/lib/brand/harvest-share';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { trackOrderQueryParsers } from '@/lib/url/query-params';

interface TrackedOrder {
  id: string;
  order_number: string;
  payment_status: string;
  fulfillment_status: string;
  return_claim_status: string;
  is_export: boolean;
  destination_country_code: string;
  grand_total_paise: number;
  wallet_used_paise?: number;
  amount_due_paise?: number;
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
  // Phone stays strictly in client state (never persisted into URL query params / browser history)
  const [phone, setPhone] = useState('');
  const [batchCode, setBatchCode] = useState(query.batch_code);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracked, setTracked] = useState<TrackedOrder | null>(null);

  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  // Keep non-PII form inputs synced if URL query params change (e.g., browser back/forward)
  const [prevQuery, setPrevQuery] = useState({
    order_number: query.order_number,
    batch_code: query.batch_code,
  });
  if (
    prevQuery.order_number !== query.order_number ||
    prevQuery.batch_code !== query.batch_code
  ) {
    setPrevQuery({
      order_number: query.order_number,
      batch_code: query.batch_code,
    });
    setOrderNumber(query.order_number);
    setBatchCode(query.batch_code);
  }

  // If arrived via email link (/track?order_number=FRF-...), focus the phone field immediately
  useEffect(() => {
    if (query.mode === 'order' && query.order_number && !phone && !tracked) {
      phoneInputRef.current?.focus();
    }
  }, [query.mode, query.order_number, phone, tracked]);

  const fetchTrackedOrder = useCallback(async (orderNo: string, phoneNum: string) => {
    const cleanedOrder = orderNo.trim().toUpperCase();
    const cleanedPhone = phoneNum.replace(/[^\d]/g, '').slice(-10);
    if (cleanedOrder.length < 5 || cleanedPhone.length < 8) {
      setError('Enter both your Order Number and the phone number used at checkout.');
      return;
    }

    setError(null);
    setTracked(null);
    setLoading(true);
    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        credentials: 'include',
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

  async function handleTrackOrder(e: FormEvent) {
    e.preventDefault();
    const cleanedOrder = orderNumber.trim().toUpperCase();

    await setQuery({
      mode: 'order',
      order_number: cleanedOrder || null,
      batch_code: null,
    });

    await fetchTrackedOrder(cleanedOrder, phone);
  }

  async function handleResetOrder() {
    setOrderNumber('');
    setPhone('');
    setTracked(null);
    setError(null);
    await setQuery({
      mode: 'order',
      order_number: null,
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
                ref={phoneInputRef}
                required
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="mt-1.5 h-11 w-full rounded-lg border border-frf-forest/20 bg-frf-ivory/60 px-3.5 text-sm text-frf-forest focus:border-frf-forest focus:bg-white focus:outline-none"
              />
              {query.order_number && !phone && !tracked && (
                <span className="mt-1 block text-[11px] text-frf-terracotta">
                  Enter the mobile number used at checkout to view your live order status.
                </span>
              )}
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
              {(tracked || query.order_number || phone) && (
                <button
                  type="button"
                  onClick={() => void handleResetOrder()}
                  aria-label="Clear tracking search"
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear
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
        const amountDuePaise = tracked.amount_due_paise ?? tracked.grand_total_paise;
        const walletUsedPaise = tracked.wallet_used_paise ?? 0;

        const paymentBadgeClass =
          tracked.payment_status === 'PAID'
            ? 'bg-emerald-50 text-emerald-800'
            : isCancelledOrExpired
              ? 'bg-rose-50 text-rose-700'
              : 'bg-amber-50 text-amber-800';
        const fulfillmentBadgeClass =
          tracked.fulfillment_status === 'CANCELLED'
            ? 'bg-rose-50 text-rose-700'
            : tracked.fulfillment_status === 'DELIVERED'
              ? 'bg-emerald-50 text-emerald-800'
              : 'bg-frf-cream text-frf-forest';

        const paymentStatusLabelMap: Record<string, string> = {
          PENDING: 'Awaiting Payment',
          PAID: 'Paid',
          PARTIALLY_REFUNDED: 'Partially Refunded',
          REFUNDED: 'Refunded',
          FAILED: 'Payment Failed',
          EXPIRED: 'Payment Expired',
          PAID_REFUND_REQUIRED: 'Refund Pending',
        };
        const fulfillmentStatusLabelMap: Record<string, string> = {
          UNFULFILLED: tracked.payment_status === 'PAID' ? 'Preparing Order' : 'Order Received',
          BATCHED_FOR_EXPORT: 'Scheduled for Export',
          PACKING: 'Freshly Packing',
          READY_TO_SHIP: 'Ready to Dispatch',
          PARTIALLY_SHIPPED: 'Partially Dispatched',
          SHIPPED: 'Dispatched',
          DELIVERED: 'Delivered',
          RTO: 'Returned to Hub',
          CANCELLED: 'Cancelled',
        };
        const paymentBadgeLabel =
          paymentStatusLabelMap[tracked.payment_status] ?? tracked.payment_status;
        const fulfillmentBadgeLabel =
          fulfillmentStatusLabelMap[tracked.fulfillment_status] ?? tracked.fulfillment_status;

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
                  {walletUsedPaise > 0 && amountDuePaise > 0
                    ? ` (${formatInrFromPaise(walletUsedPaise)} wallet applied)`
                    : ''}
                </p>
              </div>
              <div className="flex gap-2 text-[11px] font-bold">
                <span className={`rounded-md px-2.5 py-1 ${paymentBadgeClass}`}>
                  {paymentBadgeLabel}
                </span>
                <span className={`rounded-md px-2.5 py-1 ${fulfillmentBadgeClass}`}>
                  {fulfillmentBadgeLabel}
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

            {tracked.payment_status === 'PENDING' && tracked.fulfillment_status !== 'CANCELLED' && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950">
                <strong>Payment confirmation pending.</strong> If you just completed payment in
                Razorpay, confirmation usually updates within a few seconds. If you closed checkout
                before paying, please place a fresh order from our shop.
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

            {tracked.share_context &&
              canShowOrderSharePrompt({
                paymentStatus: tracked.payment_status,
                fulfillmentStatus: tracked.fulfillment_status,
              }) && (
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
