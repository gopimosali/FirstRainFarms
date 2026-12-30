'use client';

import {
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageCircle,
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
import { UpiQrCard } from '@/components/payments/UpiQrCard';
import { VillageHarvestShareCard } from '@/components/store/VillageHarvestShareCard';
import { canShowOrderSharePrompt, type OrderShareContext } from '@/lib/brand/harvest-share';
import { buildWhatsAppLink } from '@/lib/settings/payment-links';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { trackOrderQueryParsers } from '@/lib/url/query-params';

interface ManualPaymentInfo {
  upi_id: string;
  upi_payee_name: string;
  upi_deep_link: string;
  whatsapp_number: string;
  payment_note: string;
}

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
  reservation_expired?: boolean;
  reservation_expires_at?: string | null;
  manual_utr_submitted?: string | null;
  manual_payment_marked_paid?: boolean;
  manual_payment_info?: ManualPaymentInfo | null;
  support_whatsapp_number?: string | null;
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

  const [paymentActionBusy, setPaymentActionBusy] = useState<'mark_paid' | 'reset_to_pay' | null>(
    null,
  );
  const [paymentFeedback, setPaymentFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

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
    setPaymentFeedback(null);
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
    setPaymentFeedback(null);
    await setQuery({
      mode: 'order',
      order_number: null,
    });
  }

  async function handleManualPaymentAction(action: 'mark_paid' | 'reset_to_pay') {
    if (!tracked) return;

    setPaymentActionBusy(action);
    setPaymentFeedback(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(tracked.id)}/manual-payment`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          action === 'mark_paid'
            ? { action: 'mark_paid', payment_channel: 'MANUAL_UPI' }
            : { action: 'reset_to_pay' },
        ),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.ok) {
        if (data.code === 'PAYMENT_STATUS_LOCKED' || data.code === 'ORDER_CANCELLED') {
          await fetchTrackedOrder(tracked.order_number, phone);
          return;
        }
        const msg =
          res.status === 403
            ? 'Your verification session expired. Tap "Check Order Status" above once more, then try again.'
            : (data.error ?? 'Could not update payment status right now. Please try again.');
        setPaymentFeedback({ type: 'error', text: msg });
        if (data.code === 'RESERVATION_EXPIRED') {
          setTracked((prev) =>
            prev ? { ...prev, reservation_expired: true, manual_payment_info: null } : prev,
          );
        }
        return;
      }

      if (action === 'mark_paid') {
        setTracked((prev) => (prev ? { ...prev, manual_payment_marked_paid: true } : prev));
      } else {
        setTracked((prev) =>
          prev
            ? { ...prev, manual_payment_marked_paid: false, manual_utr_submitted: null }
            : prev,
        );
      }
    } catch {
      setPaymentFeedback({
        type: 'error',
        text: 'Network error updating payment status. Please try again.',
      });
    } finally {
      setPaymentActionBusy(null);
    }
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
          Check real-time dispatch &amp; courier tracking, complete a pending UPI payment, or look
          up the village origin batch code printed on your pack.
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
                  Enter the mobile number used at checkout to view your live status &amp; UPI
                  payment details.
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
        const isPendingManualOrder =
          tracked.payment_status === 'PENDING' && tracked.fulfillment_status !== 'CANCELLED';
        const hasMarkedPaid = Boolean(
          tracked.manual_payment_marked_paid || tracked.manual_utr_submitted,
        );
        const amountDuePaise = tracked.amount_due_paise ?? tracked.grand_total_paise;
        const walletUsedPaise = tracked.wallet_used_paise ?? 0;
        const manualInfo = tracked.manual_payment_info ?? null;
        const whatsappPhone =
          manualInfo?.whatsapp_number ?? tracked.support_whatsapp_number ?? null;

        const paymentBadgeClass =
          tracked.payment_status === 'PAID'
            ? 'bg-emerald-50 text-emerald-800'
            : isCancelledOrExpired || (tracked.reservation_expired && !hasMarkedPaid)
              ? 'bg-rose-50 text-rose-700'
              : 'bg-amber-50 text-amber-800';
        const fulfillmentBadgeClass =
          tracked.fulfillment_status === 'CANCELLED'
            ? 'bg-rose-50 text-rose-700'
            : tracked.fulfillment_status === 'DELIVERED'
              ? 'bg-emerald-50 text-emerald-800'
              : 'bg-frf-cream text-frf-forest';

        const reservationDeadlineLabel = tracked.reservation_expires_at
          ? new Date(tracked.reservation_expires_at).toLocaleString('en-IN', {
              day: 'numeric',
              month: 'short',
              hour: 'numeric',
              minute: '2-digit',
            })
          : null;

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
          tracked.reservation_expired && !hasMarkedPaid && isPendingManualOrder
            ? 'Payment Expired'
            : isPendingManualOrder && hasMarkedPaid
              ? 'Verifying Payment'
              : (paymentStatusLabelMap[tracked.payment_status] ?? tracked.payment_status);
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
                    ? ` (${formatInrFromPaise(walletUsedPaise)} wallet applied · ${formatInrFromPaise(amountDuePaise)} due)`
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

            {/* Pending Manual UPI Order — Case 1: Customer clicked "I Have Paid" */}
            {isPendingManualOrder && hasMarkedPaid && (
              <div className="mt-5 space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                  <div className="min-w-0">
                    <p className="font-heading text-sm font-bold text-emerald-950">
                      Payment Submitted — Awaiting Verification
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-emerald-900/90">
                      No extra step needed — our team verifies your UPI payment and confirms your
                      order shortly.
                    </p>
                  </div>
                </div>

                {paymentFeedback && (
                  <div
                    role="alert"
                    className={`rounded-lg px-3.5 py-2.5 text-xs font-medium ${
                      paymentFeedback.type === 'success'
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border border-rose-200 bg-rose-50 text-rose-900'
                    }`}
                  >
                    {paymentFeedback.text}
                  </div>
                )}

                {manualInfo && (
                  <div className="flex flex-col gap-2.5 border-t border-emerald-700/15 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-emerald-950/75">
                      Haven&apos;t completed the UPI transfer yet or want to pay again?
                    </p>
                    <button
                      type="button"
                      disabled={paymentActionBusy !== null}
                      onClick={() => void handleManualPaymentAction('reset_to_pay')}
                      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-frf-forest/25 bg-white px-4 text-xs font-bold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {paymentActionBusy === 'reset_to_pay' ? 'Resetting…' : 'Reset to Pay'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Pending Manual UPI Order — Case 2: Active payment window, awaiting UPI transfer */}
            {isPendingManualOrder && !hasMarkedPaid && manualInfo && (
              <div className="mt-5 space-y-5 rounded-2xl border border-frf-terracotta/25 bg-[#FAF8F3] p-4 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-frf-terracotta">
                      Complete UPI Payment
                    </p>
                    <h2 className="mt-0.5 font-heading text-lg font-bold text-frf-forest">
                      Pay {formatInrFromPaise(amountDuePaise)} to Confirm Your Harvest
                    </h2>
                    {walletUsedPaise > 0 && (
                      <p className="mt-0.5 text-xs text-frf-forest/70">
                        {formatInrFromPaise(walletUsedPaise)} First Rain Wallet credit is already
                        applied toward your {formatInrFromPaise(tracked.grand_total_paise)} total.
                      </p>
                    )}
                  </div>
                  {reservationDeadlineLabel && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/80 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                      <Clock className="h-3.5 w-3.5" />
                      Pay by {reservationDeadlineLabel}
                    </span>
                  )}
                </div>

                <UpiQrCard
                  upiId={manualInfo.upi_id}
                  payeeName={manualInfo.upi_payee_name}
                  amountPaise={amountDuePaise}
                  orderNumber={tracked.order_number}
                  upiDeepLink={manualInfo.upi_deep_link}
                  paymentNote={manualInfo.payment_note}
                />

                <div className="space-y-2.5 border-t border-frf-forest/10 pt-4">
                  <button
                    type="button"
                    disabled={paymentActionBusy !== null}
                    onClick={() => void handleManualPaymentAction('mark_paid')}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-frf-terracotta px-5 text-sm font-bold text-white shadow-2xs transition-colors hover:bg-frf-forest disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {paymentActionBusy === 'mark_paid'
                      ? 'Confirming…'
                      : `I Have Paid ${formatInrFromPaise(amountDuePaise)}`}
                  </button>
                  <p className="text-center text-[11px] text-frf-forest/65">
                    Tap once after paying in your UPI app — no UTR entry needed.
                  </p>

                  {paymentFeedback && (
                    <div
                      role="alert"
                      className={`rounded-lg px-3.5 py-2.5 text-xs font-medium ${
                        paymentFeedback.type === 'success'
                          ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border border-rose-200 bg-rose-50 text-rose-900'
                      }`}
                    >
                      {paymentFeedback.text}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Pending Manual UPI Order — Case 3: 24h payment window closed (hide QR) */}
            {isPendingManualOrder && !hasMarkedPaid && tracked.reservation_expired && (
              <div className="mt-5 space-y-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-4 text-xs text-amber-950">
                <p>
                  <strong>The payment window for this order has closed.</strong> Please do not send
                  a new payment for this order — place a fresh order from our shop anytime.
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href="/shop"
                    className="inline-flex min-h-10 items-center rounded-full bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
                  >
                    Place a Fresh Order
                  </Link>
                  {whatsappPhone && (
                    <a
                      href={buildWhatsAppLink(
                        whatsappPhone,
                        `Namaste First Rain Farms! I already sent UPI payment for Order ${tracked.order_number} (${formatInrFromPaise(amountDuePaise)}). Please help verify.`,
                      )}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-amber-700/25 bg-white px-4 text-xs font-semibold text-amber-950 hover:bg-amber-50"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Already paid? Contact us on WhatsApp
                    </a>
                  )}
                </div>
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
                manualUtrSubmitted: tracked.manual_utr_submitted,
                manualPaymentMarkedPaid: hasMarkedPaid,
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
