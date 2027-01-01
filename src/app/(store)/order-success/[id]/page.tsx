'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  Package,
  QrCode,
  ShieldCheck,
  Sprout,
  Star,
  Truck,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { VillageHarvestShareCard } from '@/components/store/VillageHarvestShareCard';
import { canShowOrderSharePrompt, type OrderShareContext } from '@/lib/brand/harvest-share';
import { getOrderJourneyStepLabel, getOrderJourneyStepState } from '@/lib/orders/journey';
import { formatInrFromPaise } from '@/lib/tax/gst';

interface OrderStatusPayload {
  id: string;
  order_number: string;
  created_at?: string;
  payment_status: string;
  payment_method: string | null;
  payment_mode: 'RAZORPAY' | 'WALLET';
  has_razorpay_order?: boolean;
  fulfillment_status: string;
  is_export: boolean;
  destination_country_code: string;
  subtotal_paise?: number;
  discount_paise?: number;
  coupon_code?: string | null;
  shipping_fee_paise?: number;
  shipping_tax_paise?: number;
  grand_total_paise: number;
  wallet_used_paise?: number;
  amount_due_paise: number;
  paid_at?: string | null;
  shipping_carrier_label?: string | null;
  shipping_distance_km?: number | null;
  share_context?: OrderShareContext | null;
  items: Array<{
    id: string;
    product_id?: string;
    product_slug?: string | null;
    title: string;
    variant: string;
    batch_code: string | null;
    is_made_to_order: boolean;
    made_to_order_dispatch_by: string | null;
    quantity: number;
    line_total_paise: number;
    review_status?: 'PENDING' | 'PUBLISHED' | 'HIDDEN' | null;
  }>;
}

const JOURNEY_STEPS = [
  { key: 'reserved', label: 'Order Confirmed', icon: CheckCircle2 },
  { key: 'packing', label: 'Freshly Packed', icon: Sprout },
  { key: 'shipped', label: 'Dispatched', icon: Truck },
  { key: 'delivered', label: 'Delivered', icon: Package },
] as const;

export default function OrderSuccessPage() {
  const params = useParams<{ id: string }>();
  const orderId = params?.id;
  const [order, setOrder] = useState<OrderStatusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [copiedOrderNo, setCopiedOrderNo] = useState(false);

  async function refreshOrderStatus(id: string) {
    setRefreshingStatus(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(id)}/status?sync=1`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as OrderStatusPayload;
        setOrder(data);
      }
    } catch {
      // Ignore transient refresh failure
    } finally {
      setRefreshingStatus(false);
    }
  }

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    let attempts = 0;

    async function poll() {
      try {
        // Trigger authoritative Razorpay server sync on attempt 1 and attempt 4 if still PENDING
        const syncParam = attempts === 1 || attempts === 4 ? '?sync=1' : '';
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderId)}/status${syncParam}`,
          {
            credentials: 'include',
            cache: 'no-store',
          },
        );
        if (!res.ok) {
          if (active) setError('We could not find this order confirmation.');
          return;
        }
        const data = (await res.json()) as OrderStatusPayload;
        if (active) {
          setOrder(data);
        }
        if (
          data.payment_status === 'PENDING' &&
          data.payment_mode === 'RAZORPAY' &&
          data.has_razorpay_order !== false &&
          attempts < 12 &&
          active
        ) {
          attempts += 1;
          setTimeout(poll, 2500);
        }
      } catch {
        if (active) setError('Network error checking payment status.');
      }
    }

    void poll();
    return () => {
      active = false;
    };
  }, [orderId]);

  function handleCopyOrderNumber(orderNumber: string) {
    void navigator.clipboard?.writeText(orderNumber);
    setCopiedOrderNo(true);
    setTimeout(() => setCopiedOrderNo(false), 1800);
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="frf-paper-card rounded-3xl p-8">
          <XCircle className="mx-auto h-10 w-10 text-frf-terracotta" />
          <h1 className="mt-4 font-heading text-2xl font-bold text-frf-forest">{error}</h1>
          <p className="mt-2 text-sm text-frf-forest/70">
            Sign in to your account or use your Order Number and mobile number on our Track Order
            page.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/track"
              className="inline-flex min-h-11 items-center rounded-full bg-frf-forest px-6 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              Track Order
            </Link>
            <Link
              href="/shop"
              className="inline-flex min-h-11 items-center rounded-full border border-frf-forest/20 bg-white px-6 text-xs font-semibold text-frf-forest hover:border-frf-terracotta"
            >
              Back to Shop
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="animate-pulse space-y-6">
          <div className="h-36 rounded-3xl bg-frf-forest/10" />
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="h-80 rounded-3xl bg-white/80 lg:col-span-7" />
            <div className="h-80 rounded-3xl bg-white/80 lg:col-span-5" />
          </div>
        </div>
      </div>
    );
  }

  const isCancelled = order.fulfillment_status === 'CANCELLED';
  const isRto = order.fulfillment_status === 'RTO';
  const isDelivered = !isCancelled && order.fulfillment_status === 'DELIVERED';
  const isShipped =
    !isCancelled &&
    (order.fulfillment_status === 'SHIPPED' || order.fulfillment_status === 'PARTIALLY_SHIPPED');
  const isExpired = !isCancelled && order.payment_status === 'EXPIRED';
  const isFailed = !isCancelled && order.payment_status === 'FAILED';
  const isRefunded = order.payment_status === 'REFUNDED';
  const isPaid =
    !isCancelled &&
    (order.payment_status === 'PAID' || order.payment_status === 'PARTIALLY_REFUNDED');
  const isClosedUnpaid = isCancelled || isExpired || isFailed;
  const isPendingPayment = !isCancelled && order.payment_status === 'PENDING';
  const isPendingRazorpay = isPendingPayment && order.has_razorpay_order !== false;
  const isUnpaidLegacyOrder = isPendingPayment && order.has_razorpay_order === false;

  const placedDateLabel = order.created_at
    ? new Date(order.created_at).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  const mtoItem = order.items.find((item) => item.is_made_to_order);

  const heroMeta = isCancelled
    ? {
        title: 'Order Cancelled',
        subtitle: 'No payment is needed — any wallet credit used has been restored.',
        bgClass: 'bg-[#3B1F1E] text-frf-cream',
        badgeClass: 'bg-rose-500/20 text-rose-100 border-rose-300/30',
        badgeText: 'Cancelled',
      }
    : isExpired
      ? {
          title: 'Order Expired',
          subtitle: 'This order closed before payment was completed.',
          bgClass: 'bg-[#3B1F1E] text-frf-cream',
          badgeClass: 'bg-rose-500/20 text-rose-100 border-rose-300/30',
          badgeText: 'Expired',
        }
      : isFailed
        ? {
            title: 'Payment Not Completed',
            subtitle: 'Items were released back to inventory — no amount was deducted on our end.',
            bgClass: 'bg-[#3B1F1E] text-frf-cream',
            badgeClass: 'bg-rose-500/20 text-rose-100 border-rose-300/30',
            badgeText: 'Failed',
          }
        : isRefunded
          ? {
              title: 'Order Refunded',
              subtitle: 'Your refund and GST credit note have been processed.',
              bgClass: 'bg-frf-forest-deep text-frf-cream',
              badgeClass: 'bg-frf-ochre/25 text-frf-cream border-frf-ochre/40',
              badgeText: 'Refunded',
            }
          : isRto
            ? {
                title: 'Shipment Returned',
                subtitle: 'Returned to our hub — contact us on WhatsApp or email for help.',
                bgClass: 'bg-[#3B1F1E] text-frf-cream',
                badgeClass: 'bg-amber-400/20 text-amber-100 border-amber-300/30',
                badgeText: 'Returned to Hub',
              }
            : isPaid && isDelivered
              ? {
                  title: 'Order Delivered',
                  subtitle: 'We hope you enjoy this village harvest — rate your items below anytime.',
                  bgClass: 'bg-frf-forest text-frf-cream',
                  badgeClass: 'bg-emerald-400/20 text-emerald-100 border-emerald-300/30',
                  badgeText: 'Delivered',
                }
              : isPaid && isShipped
                ? {
                    title:
                      order.fulfillment_status === 'PARTIALLY_SHIPPED'
                        ? 'Partially Dispatched'
                        : 'Order Dispatched',
                    subtitle: order.is_export
                      ? `On its way via Friday air dispatch to ${order.destination_country_code}.`
                      : 'Your fresh harvest is on its way from our village producers.',
                    bgClass: 'bg-frf-forest text-frf-cream',
                    badgeClass: 'bg-emerald-400/20 text-emerald-100 border-emerald-300/30',
                    badgeText:
                      order.fulfillment_status === 'PARTIALLY_SHIPPED'
                        ? 'Partially Dispatched'
                        : 'Dispatched',
                  }
                : isPaid
                  ? {
                      title: 'Order Confirmed',
                      subtitle: order.is_export
                        ? `Scheduled for Friday air dispatch to ${order.destination_country_code}.`
                        : mtoItem
                          ? `Freshly picked to order — dispatch by ${mtoItem.made_to_order_dispatch_by ?? 'your harvest date'}.`
                          : 'Our village producers are preparing your fresh batch.',
                      bgClass: 'bg-frf-forest text-frf-cream',
                      badgeClass: 'bg-emerald-400/20 text-emerald-100 border-emerald-300/30',
                      badgeText: 'Paid & Confirmed',
                    }
                  : isUnpaidLegacyOrder
                    ? {
                        title: 'Payment Not Completed',
                        subtitle:
                          'This order was not completed. Place a fresh order anytime to pay securely with Razorpay.',
                        bgClass: 'bg-[#3B1F1E] text-frf-cream',
                        badgeClass: 'bg-rose-500/20 text-rose-100 border-rose-300/30',
                        badgeText: 'Unpaid',
                      }
                    : {
                        title: 'Checking Payment Status…',
                        subtitle: 'Waiting for verified confirmation. This page updates automatically.',
                        bgClass: 'bg-frf-forest text-frf-cream',
                        badgeClass: 'bg-frf-ochre/25 text-frf-cream border-frf-ochre/45',
                        badgeText: 'Processing',
                      };

  return (
    <div className="bg-frf-ivory pb-16">
      {/* Compact Status Header */}
      <section className={`border-b border-frf-forest/15 ${heroMeta.bgClass}`}>
        <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${heroMeta.badgeClass}`}
            >
              {isPaid && !isRto ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : isClosedUnpaid || isRto ? (
                <XCircle className="h-3.5 w-3.5" />
              ) : (
                <Clock className="h-3.5 w-3.5" />
              )}
              {heroMeta.badgeText}
            </span>

            <button
              type="button"
              onClick={() => handleCopyOrderNumber(order.order_number)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-frf-cream/20 bg-white/10 px-3 font-mono text-xs font-semibold text-frf-cream transition-colors hover:bg-white/20"
            >
              {order.order_number}
              {copiedOrderNo ? (
                <Check className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <Copy className="h-3.5 w-3.5 opacity-75" />
              )}
            </button>
          </div>

          <h1 className="mt-2.5 font-heading text-xl font-bold leading-snug text-frf-cream sm:text-2xl">
            {heroMeta.title}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-frf-cream/80 sm:text-sm">
            {heroMeta.subtitle}
          </p>
        </div>
      </section>

      {/* Main 2-Column Content */}
      <div className="mx-auto max-w-5xl px-4 pt-5 sm:px-6 sm:pt-7 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT COLUMN (7 cols): Primary Status / Journey */}
          <div className="space-y-6 lg:col-span-7">
            {/* CASE 1: Cancelled / Expired / Failed */}
            {isClosedUnpaid && (
              <div className="frf-paper-card overflow-hidden rounded-3xl">
                <div className="border-b border-rose-200/70 bg-rose-50/75 px-6 py-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-rose-800">
                    Order Closed
                  </p>
                </div>
                <div className="space-y-4 p-6">
                  <p className="text-sm leading-relaxed text-frf-forest/85">
                    {isCancelled
                      ? 'This order was cancelled and will not be packed or dispatched.'
                      : 'This order expired before payment was completed.'}
                  </p>
                  <p className="text-xs leading-relaxed text-frf-forest/70">
                    Any First Rain Wallet credit applied to this order has been automatically
                    restored. If your bank account was debited, write to our farm desk with your
                    order number and payment reference so we can help right away.
                  </p>
                  <div className="flex flex-wrap gap-3 pt-2">
                    <Link
                      href="/shop"
                      className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
                    >
                      Place a Fresh Order
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href="/contact"
                      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-frf-forest/20 bg-white px-5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
                    >
                      Contact Farm Desk
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* CASE 2: Refunded */}
            {isRefunded && (
              <div className="frf-paper-card rounded-3xl p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-frf-terracotta">
                  Refund Processed
                </p>
                <p className="mt-2 text-sm leading-relaxed text-frf-forest/80">
                  Your refund for order <strong className="font-mono">{order.order_number}</strong>{' '}
                  has been completed. Wallet credits appear immediately in your{' '}
                  <Link href="/account" className="font-semibold text-frf-terracotta underline">
                    Account
                  </Link>
                  ; bank/UPI refunds typically settle within 3–5 business days.
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link
                    href="/shop"
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
                  >
                    Explore Village Harvests
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href="/contact"
                    className="inline-flex min-h-11 items-center rounded-full border border-frf-forest/20 bg-white px-5 text-xs font-semibold text-frf-forest hover:border-frf-terracotta"
                  >
                    Contact Support
                  </Link>
                </div>
              </div>
            )}

            {/* CASE 3: Paid Order — Harvest-to-Home Journey Stepper */}
            {isPaid && !isRto && (
              <section className="frf-paper-card overflow-hidden rounded-3xl">
                <div className="border-b border-frf-forest/10 bg-frf-cream/60 px-6 py-4">
                  <h2 className="font-heading text-base font-bold text-frf-forest">
                    Your Harvest-to-Home Journey
                  </h2>
                  <p className="mt-0.5 text-xs text-frf-forest/70">
                    {isDelivered
                      ? 'Delivered to your doorstep — every jar and pouch traced back to its village batch.'
                      : 'Every jar and pouch is packed fresh and traced back to its village batch.'}
                  </p>
                </div>

                <div className="p-6">
                  <ol className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    {JOURNEY_STEPS.map((step, idx) => {
                      const Icon = step.icon;
                      const stepState = getOrderJourneyStepState(order.fulfillment_status, idx);
                      const isDone = stepState === 'done';
                      const isInProgress = stepState === 'in_progress';
                      return (
                        <li
                          key={step.key}
                          className={`rounded-2xl border p-3.5 transition-colors ${
                            isInProgress
                              ? 'border-frf-terracotta/40 bg-frf-cream/75'
                              : isDone
                                ? 'border-frf-sage/30 bg-emerald-50/40'
                                : 'border-frf-forest/10 bg-frf-ivory/60 opacity-65'
                          }`}
                        >
                          <div
                            className={`flex h-8 w-8 items-center justify-center rounded-full ${
                              isDone || isInProgress
                                ? 'bg-frf-forest text-frf-cream'
                                : 'bg-frf-forest/10 text-frf-forest/55'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>
                          <p className="mt-2.5 text-xs font-bold text-frf-forest">{step.label}</p>
                          <p
                            className={`mt-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                              isDone
                                ? 'text-emerald-700'
                                : isInProgress
                                  ? 'text-frf-terracotta'
                                  : 'text-frf-forest/50'
                            }`}
                          >
                            {getOrderJourneyStepLabel(stepState)}
                          </p>
                        </li>
                      );
                    })}
                  </ol>

                  {order.is_export && !isDelivered && (
                    <div className="mt-5 flex items-start gap-2.5 rounded-2xl bg-frf-cream/70 p-4 text-xs text-frf-forest">
                      <Globe className="mt-0.5 h-4 w-4 shrink-0 text-frf-terracotta" />
                      <span>
                        <strong>Weekly International Air Dispatch:</strong>{' '}
                        {isShipped
                          ? `Your parcel has been dispatched via our consolidated air shipment to `
                          : `Your parcel joins our consolidated Friday export shipment to `}
                        <strong>{order.destination_country_code}</strong> (Zero-Rated 0% GST under
                        LUT).
                      </span>
                    </div>
                  )}

                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                      href={`/track?order_number=${encodeURIComponent(order.order_number)}`}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
                    >
                      {isDelivered ? 'View Delivery Details' : 'Track Live Dispatch'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href="/shop"
                      className="inline-flex min-h-11 items-center rounded-full border border-frf-forest/20 bg-white px-5 text-xs font-semibold text-frf-forest hover:border-frf-terracotta"
                    >
                      Continue Shopping
                    </Link>
                  </div>
                </div>
              </section>
            )}

            {/* CASE 4: Razorpay Pending Polling */}
            {isPendingRazorpay && (
              <section className="frf-paper-card rounded-3xl p-6 text-center">
                <Clock className="mx-auto h-9 w-9 animate-pulse text-frf-ochre" />
                <h2 className="mt-3 font-heading text-lg font-bold text-frf-forest">
                  Confirming with Razorpay…
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-frf-forest/70">
                  We are waiting for your bank&apos;s verified confirmation webhook. Please keep
                  this page open for a few seconds — do not refresh or pay twice.
                </p>
                <div className="mt-4">
                  <button
                    type="button"
                    disabled={refreshingStatus}
                    onClick={() => void refreshOrderStatus(order.id)}
                    className="inline-flex min-h-10 items-center justify-center rounded-full border border-frf-forest/20 bg-frf-ivory px-4 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-forest disabled:opacity-50"
                  >
                    {refreshingStatus ? 'Checking…' : 'Refresh Status'}
                  </button>
                </div>
              </section>
            )}

            {/* CASE 5: Legacy Unpaid Order Without Gateway Reference */}
            {isUnpaidLegacyOrder && (
              <section className="frf-paper-card rounded-3xl p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-frf-terracotta">
                  Order Not Paid
                </p>
                <p className="mt-2 text-sm leading-relaxed text-frf-forest/80">
                  This order does not have a completed online payment. Place a fresh order from our
                  shop to pay securely via UPI, cards, or netbanking.
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link
                    href="/shop"
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-forest px-6 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
                  >
                    Place a Fresh Order
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href="/contact"
                    className="inline-flex min-h-11 items-center rounded-full border border-frf-forest/20 bg-white px-5 text-xs font-semibold text-frf-forest hover:border-frf-terracotta"
                  >
                    Contact Farm Desk
                  </Link>
                </div>
              </section>
            )}

            {/* Polite Word-of-Mouth Sharing: ONLY after payment is confirmed (PAID) */}
            {order.share_context &&
              canShowOrderSharePrompt({
                paymentStatus: order.payment_status,
                fulfillmentStatus: order.fulfillment_status,
              }) && <VillageHarvestShareCard share={order.share_context} />}
          </div>

          {/* RIGHT COLUMN (5 cols): Heirloom Order Summary / Receipt */}
          <aside className="lg:sticky lg:top-24 lg:col-span-5">
            <div className="frf-paper-card overflow-hidden rounded-3xl">
              <div className="flex items-center justify-between border-b border-frf-forest/10 bg-frf-cream/65 px-5 py-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-frf-terracotta">
                    Order Summary
                  </p>
                  <p className="mt-0.5 font-mono text-xs font-bold text-frf-forest">
                    {order.order_number}
                  </p>
                </div>
                {placedDateLabel && (
                  <span className="text-[11px] font-medium text-frf-forest/65">
                    {placedDateLabel}
                  </span>
                )}
              </div>

              <div className="p-5">
                <ul className="divide-y divide-frf-forest/10">
                  {order.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3 py-3.5 first:pt-0"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-frf-forest">{item.title}</p>
                        <p className="mt-0.5 text-xs text-frf-forest/65">
                          {item.variant} × {item.quantity}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          {item.batch_code ? (
                            <Link
                              href={`/batch/${item.batch_code}`}
                              className="inline-flex items-center gap-1 rounded-full border border-frf-terracotta/25 bg-frf-cream/70 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-frf-terracotta transition-colors hover:bg-frf-terracotta hover:text-white"
                            >
                              <QrCode className="h-3 w-3" />
                              Batch {item.batch_code}
                            </Link>
                          ) : isClosedUnpaid ? (
                            <span className="text-[11px] text-frf-forest/50">
                              Order not fulfilled
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-frf-terracotta">
                              <Sprout className="h-3 w-3" />
                              Freshly picked · batch stamped at harvest
                              {item.made_to_order_dispatch_by
                                ? ` (by ${item.made_to_order_dispatch_by})`
                                : ''}
                            </span>
                          )}

                          {isPaid &&
                            order.fulfillment_status === 'DELIVERED' &&
                            item.product_slug &&
                            (item.review_status ? (
                              <Link
                                href={`/products/${item.product_slug}#customer-reviews`}
                                className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                {item.review_status === 'PUBLISHED'
                                  ? 'Reviewed'
                                  : 'Review Submitted'}
                              </Link>
                            ) : (
                              <Link
                                href={`/products/${item.product_slug}#write-review`}
                                className="inline-flex items-center gap-1 rounded-full bg-frf-forest px-2.5 py-0.5 text-[10px] font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
                              >
                                <Star className="h-3 w-3 fill-frf-ochre text-frf-ochre" />
                                Rate &amp; Review
                              </Link>
                            ))}
                        </div>
                      </div>
                      <p className="shrink-0 font-mono text-xs font-bold tabular-nums text-frf-forest">
                        {formatInrFromPaise(item.line_total_paise)}
                      </p>
                    </li>
                  ))}
                </ul>

                {/* Transparent Price Breakdown */}
                <div className="mt-3 space-y-2 border-t border-frf-forest/10 pt-4 text-xs">
                  {typeof order.subtotal_paise === 'number' && (
                    <div className="flex justify-between text-frf-forest/75">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">
                        {formatInrFromPaise(order.subtotal_paise)}
                      </span>
                    </div>
                  )}

                  {typeof order.discount_paise === 'number' && order.discount_paise > 0 && (
                    <div className="flex justify-between text-emerald-800">
                      <span>Discount{order.coupon_code ? ` (${order.coupon_code})` : ''}</span>
                      <span className="font-mono tabular-nums">
                        -{formatInrFromPaise(order.discount_paise)}
                      </span>
                    </div>
                  )}

                  {typeof order.shipping_fee_paise === 'number' && (
                    <div className="flex justify-between text-frf-forest/75">
                      <span>
                        Shipping
                        {order.shipping_carrier_label
                          ? ` (${order.shipping_carrier_label}${
                              order.shipping_distance_km != null
                                ? ` · ${order.shipping_distance_km} km`
                                : ''
                            })`
                          : ''}
                      </span>
                      <span className="font-mono tabular-nums">
                        {order.shipping_fee_paise === 0
                          ? 'Free'
                          : formatInrFromPaise(order.shipping_fee_paise)}
                      </span>
                    </div>
                  )}

                  {typeof order.wallet_used_paise === 'number' && order.wallet_used_paise > 0 && (
                    <div className="flex justify-between text-frf-terracotta">
                      <span>First Rain Wallet</span>
                      <span className="font-mono tabular-nums">
                        -{formatInrFromPaise(order.wallet_used_paise)}
                      </span>
                    </div>
                  )}

                  <div className="flex items-baseline justify-between border-t border-frf-forest/12 pt-3 text-sm font-bold text-frf-forest">
                    <span>
                      {isPaid
                        ? 'Total Paid'
                        : isPendingPayment
                          ? 'Amount Payable'
                          : 'Order Total'}
                    </span>
                    <span className="font-heading text-xl tabular-nums">
                      {formatInrFromPaise(
                        isPendingPayment ? order.amount_due_paise : order.grand_total_paise,
                      )}
                    </span>
                  </div>
                </div>

                {/* Quick Utility Links */}
                {!isClosedUnpaid && !isRefunded && (
                  <div className="mt-5 flex flex-wrap gap-2 border-t border-frf-forest/10 pt-4">
                    <Link
                      href={`/track?order_number=${encodeURIComponent(order.order_number)}`}
                      className="inline-flex min-h-10 flex-1 items-center justify-center rounded-full border border-frf-forest/20 bg-white px-4 text-xs font-semibold text-frf-forest hover:border-frf-terracotta"
                    >
                      Track Status
                    </Link>
                    <Link
                      href="/shop"
                      className="inline-flex min-h-10 flex-1 items-center justify-center rounded-full bg-frf-cream px-4 text-xs font-semibold text-frf-forest hover:bg-frf-cream-dark"
                    >
                      Shop More
                    </Link>
                  </div>
                )}

                <p className="mt-4 flex items-center justify-center gap-1.5 border-t border-frf-forest/8 pt-3.5 text-center text-[11px] text-frf-forest/55">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-frf-sage" />
                  <span>First Rain Farms · Life Grows Here, Naturally.</span>
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
