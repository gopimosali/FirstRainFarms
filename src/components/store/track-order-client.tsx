'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ExternalLink, Package, QrCode, Search, Truck } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { formatInrFromPaise } from '@/lib/tax/gst';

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
}

const SAMPLE_BATCHES = ['FRF-GHE-2612A', 'FRF-TUR-2612A', 'FRF-OIL-2612A'];

export function TrackOrderClient() {
  const router = useRouter();
  const [mode, setMode] = useState<'order' | 'batch'>('order');
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracked, setTracked] = useState<TrackedOrder | null>(null);

  async function handleTrackOrder(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setTracked(null);
    setLoading(true);
    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_number: orderNumber, phone }),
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
  }

  function handleBatchLookup(e: FormEvent) {
    e.preventDefault();
    const cleaned = batchCode.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/batch/${encodeURIComponent(cleaned)}`);
  }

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
          Check real-time dispatch &amp; courier tracking, or look up the village origin QR code
          printed on your jar.
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="mt-7 grid grid-cols-2 gap-2 rounded-xl border border-frf-forest/12 bg-white p-1.5 shadow-2xs">
        <button
          type="button"
          onClick={() => {
            setMode('order');
            setError(null);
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
            setMode('batch');
            setError(null);
          }}
          className={`flex min-h-11 items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
            mode === 'batch'
              ? 'bg-frf-forest text-white'
              : 'text-frf-forest/75 hover:bg-frf-ivory'
          }`}
        >
          <QrCode className="h-4 w-4" />
          Verify Batch QR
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
                className="mt-1.5 h-11 w-full rounded-lg border border-frf-forest/20 bg-frf-ivory/60 px-3.5 font-mono text-sm text-frf-forest focus:border-frf-forest focus:bg-white focus:outline-none"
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

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-frf-forest px-5 text-sm font-bold text-white transition-colors hover:bg-frf-terracotta disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
              {loading ? 'Checking Status…' : 'Check Order Status'}
            </button>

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
                placeholder="e.g. FRF-GHE-2612A"
                className="mt-1.5 h-11 w-full rounded-lg border border-frf-forest/20 bg-frf-ivory/60 px-3.5 font-mono text-sm uppercase text-frf-forest focus:border-frf-forest focus:bg-white focus:outline-none"
              />
            </label>

            <button
              type="submit"
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-frf-forest px-5 text-sm font-bold text-white transition-colors hover:bg-frf-terracotta"
            >
              View Village Origin &amp; Lab Record
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="border-t border-frf-forest/10 pt-4">
              <p className="text-[11px] font-semibold text-frf-forest/60">Try a live batch code:</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {SAMPLE_BATCHES.map((code) => (
                  <Link
                    key={code}
                    href={`/batch/${code}`}
                    className="rounded-lg border border-frf-forest/15 bg-frf-ivory px-3 py-1.5 font-mono text-xs font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta"
                  >
                    {code}
                  </Link>
                ))}
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Tracked Order Result Card */}
      {tracked && (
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
              <span className="rounded-md bg-frf-sage/15 px-2.5 py-1 text-frf-sage">
                {tracked.payment_status}
              </span>
              <span className="rounded-md bg-frf-cream px-2.5 py-1 text-frf-forest">
                {tracked.fulfillment_status}
              </span>
            </div>
          </div>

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
                      rel="noreferrer"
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
                    <strong className="text-frf-forest">{item.productTitle}</strong> ({item.variantLabel}) ×{' '}
                    {item.quantity}
                  </span>
                </div>
                {item.batchCode ? (
                  <Link
                    href={`/batch/${item.batchCode}`}
                    className="font-mono text-[11px] font-semibold text-frf-terracotta hover:underline"
                  >
                    {item.batchCode}
                  </Link>
                ) : (
                  <span className="text-right text-[11px] font-medium text-frf-terracotta">
                    {item.isMadeToOrder
                      ? `Freshly picked to order${item.madeToOrderDispatchBy ? ` · dispatches by ${item.madeToOrderDispatchBy}` : ''}`
                      : 'Batch not available'}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
