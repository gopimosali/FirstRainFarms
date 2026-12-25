'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MessageCircle,
  QrCode,
  Smartphone,
} from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { buildWhatsAppLink } from '@/lib/settings/payment-links';
import { formatInrFromPaise } from '@/lib/tax/gst';

interface OrderStatusPayload {
  id: string;
  order_number: string;
  payment_status: string;
  payment_method: string | null;
  payment_mode: 'RAZORPAY' | 'MANUAL_UPI' | 'WALLET';
  fulfillment_status: string;
  is_export: boolean;
  destination_country_code: string;
  grand_total_paise: number;
  amount_due_paise: number;
  manual_utr_submitted: string | null;
  manual_payment_info: {
    upi_id: string;
    upi_payee_name: string;
    upi_deep_link: string;
    bank_account_name: string;
    bank_account_number: string;
    bank_ifsc: string;
    bank_name: string;
    whatsapp_number: string;
    payment_note: string;
  } | null;
  items: Array<{
    id: string;
    title: string;
    variant: string;
    batch_code: string | null;
    is_made_to_order: boolean;
    made_to_order_dispatch_by: string | null;
    quantity: number;
    line_total_paise: number;
  }>;
}

export default function OrderSuccessPage() {
  const params = useParams<{ id: string }>();
  const orderId = params?.id;
  const [order, setOrder] = useState<OrderStatusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [utrInput, setUtrInput] = useState('');
  const [channel, setChannel] = useState<'MANUAL_UPI' | 'MANUAL_BANK'>('MANUAL_UPI');
  const [utrSubmitting, setUtrSubmitting] = useState(false);
  const [utrMessage, setUtrMessage] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    let attempts = 0;

    async function poll() {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
          credentials: 'include',
        });
        if (!res.ok) {
          if (active) setError('Unable to load order confirmation.');
          return;
        }
        const data = (await res.json()) as OrderStatusPayload;
        if (active) {
          setOrder(data);
          if (data.manual_utr_submitted && !utrInput) {
            setUtrInput(data.manual_utr_submitted);
          }
        }
        // Only auto-poll for Razorpay webhook confirmation (manual UPI waits for admin verification)
        if (
          data.payment_status === 'PENDING' &&
          data.payment_mode === 'RAZORPAY' &&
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
  }, [orderId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSubmitUtr(e: FormEvent) {
    e.preventDefault();
    if (!order) return;
    setUtrSubmitting(true);
    setUtrMessage(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/manual-payment`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          utr_reference: utrInput.trim(),
          payment_channel: channel,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; utr_submitted?: string; error?: string };
      if (!res.ok || !json.ok) {
        setUtrMessage(json.error ?? 'Could not save reference number.');
        return;
      }
      setOrder((prev) =>
        prev ? { ...prev, manual_utr_submitted: json.utr_submitted ?? utrInput.trim() } : prev,
      );
      setUtrMessage(
        'Transaction reference received! Our team will verify your transfer and confirm your order shortly.',
      );
    } catch {
      setUtrMessage('Network error submitting transaction reference.');
    } finally {
      setUtrSubmitting(false);
    }
  }

  function handleCopyUpi(upiId: string) {
    void navigator.clipboard?.writeText(upiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 1800);
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-heading text-2xl font-bold text-frf-forest">{error}</h1>
        <Link
          href="/shop"
          className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-frf-forest px-6 text-sm font-semibold text-white"
        >
          Back to Shop
        </Link>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <Clock className="mx-auto h-10 w-10 animate-pulse text-frf-terracotta" />
        <h1 className="mt-4 font-heading text-2xl font-bold text-frf-forest">
          Loading your order…
        </h1>
      </div>
    );
  }

  const isPaid = order.payment_status === 'PAID';
  const showManualPaymentBox =
    !isPaid && order.payment_mode === 'MANUAL_UPI' && order.manual_payment_info;
  const info = order.manual_payment_info;

  const whatsappUrl = info
    ? buildWhatsAppLink(
        info.whatsapp_number,
        `Namaste First Rain Farms! I have paid ${formatInrFromPaise(order.amount_due_paise)} for Order ${order.order_number}.${order.manual_utr_submitted ? ` UTR/Ref: ${order.manual_utr_submitted}` : ''} Sharing screenshot here.`,
      )
    : null;

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <div className="frf-paper-card rounded-2xl p-6 sm:p-8">
        <div className="flex items-center gap-3">
          {isPaid ? (
            <CheckCircle2 className="h-9 w-9 shrink-0 text-frf-sage" />
          ) : (
            <Clock className="h-9 w-9 shrink-0 text-frf-ochre" />
          )}
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-frf-terracotta">
              Order {order.order_number}
            </p>
            <h1 className="font-heading text-2xl font-bold text-frf-forest">
              {isPaid
                ? 'Payment Confirmed! Your Harvest Is Reserved'
                : showManualPaymentBox
                  ? 'Order Placed — Complete UPI / Bank Payment'
                  : 'Payment Processing…'}
            </h1>
          </div>
        </div>

        {/* Manual UPI / Bank Transfer Instructions & UTR Submission */}
        {showManualPaymentBox && info && (
          <div className="mt-6 space-y-5 rounded-xl border border-frf-terracotta/25 bg-frf-cream/55 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-frf-forest/10 pb-3">
              <div>
                <p className="text-xs font-semibold text-frf-forest/70">Exact Amount to Pay</p>
                <p className="font-heading text-2xl font-bold tabular-nums text-frf-forest">
                  {formatInrFromPaise(order.amount_due_paise)}
                </p>
              </div>
              <span className="rounded-md bg-white px-2.5 py-1 text-[11px] font-bold text-frf-terracotta">
                Fresh Stock Held for 24h
              </span>
            </div>

            {/* Option 1: UPI */}
            <div className="rounded-xl border border-frf-forest/10 bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-forest">
                  <Smartphone className="h-4 w-4 text-frf-terracotta" />
                  Option 1: Pay via UPI (GPay / PhonePe / Paytm)
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-frf-ivory px-3 py-2.5">
                <div>
                  <p className="font-mono text-sm font-bold text-frf-forest">{info.upi_id}</p>
                  <p className="text-[11px] text-frf-forest/65">{info.upi_payee_name}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyUpi(info.upi_id)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-frf-forest/20 bg-white px-3.5 text-xs font-bold text-frf-forest hover:border-frf-terracotta"
                  >
                    {copiedUpi ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-frf-sage" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy UPI
                      </>
                    )}
                  </button>
                  <a
                    href={info.upi_deep_link}
                    className="inline-flex min-h-11 items-center rounded-lg bg-frf-forest px-3.5 text-xs font-bold text-white hover:bg-frf-terracotta sm:hidden"
                  >
                    Open UPI App
                  </a>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-frf-forest/65">{info.payment_note}</p>
            </div>

            {/* Option 2: Bank Transfer */}
            <div className="rounded-xl border border-frf-forest/10 bg-white p-4">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-forest">
                <Building2 className="h-4 w-4 text-frf-terracotta" />
                Option 2: Bank Transfer (IMPS / NEFT)
              </p>
              <dl className="mt-2.5 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] text-frf-forest/55">Account Name</dt>
                  <dd className="font-semibold text-frf-forest">{info.bank_account_name}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-frf-forest/55">Bank</dt>
                  <dd className="font-semibold text-frf-forest">{info.bank_name}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-frf-forest/55">Account Number</dt>
                  <dd className="font-mono font-semibold text-frf-forest">
                    {info.bank_account_number}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-frf-forest/55">IFSC Code</dt>
                  <dd className="font-mono font-semibold text-frf-forest">{info.bank_ifsc}</dd>
                </div>
              </dl>
            </div>

            {/* Step 2: Submit UTR / Reference */}
            <form
              onSubmit={handleSubmitUtr}
              className="space-y-3 rounded-xl border border-frf-forest/12 bg-white p-4"
            >
              <p className="text-xs font-bold text-frf-forest">
                Already paid? Submit your UTR / Transaction Reference:
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setChannel('MANUAL_UPI')}
                  className={`min-h-11 rounded-lg border px-2 text-xs font-semibold ${
                    channel === 'MANUAL_UPI'
                      ? 'border-frf-forest bg-frf-forest text-white'
                      : 'border-frf-forest/15 bg-frf-ivory text-frf-forest'
                  }`}
                >
                  Paid via UPI
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('MANUAL_BANK')}
                  className={`min-h-11 rounded-lg border px-2 text-xs font-semibold ${
                    channel === 'MANUAL_BANK'
                      ? 'border-frf-forest bg-frf-forest text-white'
                      : 'border-frf-forest/15 bg-frf-ivory text-frf-forest'
                  }`}
                >
                  Bank Transfer
                </button>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  required
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value)}
                  placeholder="Enter 12-digit UPI UTR / Bank Ref #"
                  className="h-11 flex-1 rounded-lg border border-frf-forest/20 bg-frf-ivory/60 px-3.5 font-mono text-xs text-frf-forest focus:border-frf-forest focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={utrSubmitting}
                  className="min-h-11 rounded-lg bg-frf-terracotta px-5 text-xs font-bold text-white transition-colors hover:bg-frf-forest disabled:opacity-50"
                >
                  {utrSubmitting ? 'Saving…' : 'Submit Reference'}
                </button>
              </div>
              {order.manual_utr_submitted && (
                <p className="text-xs font-semibold text-frf-sage">
                  ✓ Submitted reference: <span className="font-mono">{order.manual_utr_submitted}</span>{' '}
                  (awaiting quick admin verification)
                </p>
              )}
              {utrMessage && <p className="text-xs text-frf-forest/80">{utrMessage}</p>}
            </form>

            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-frf-sage/40 bg-white px-4 text-xs font-bold text-frf-forest transition-colors hover:bg-frf-sage hover:text-white"
              >
                <MessageCircle className="h-4 w-4 text-frf-sage" />
                Send Payment Screenshot on WhatsApp (Fastest Confirmation)
              </a>
            )}
          </div>
        )}

        {isPaid && (
          <p className="mt-3 text-sm text-frf-forest/75">
            {order.is_export
              ? `Your order is scheduled for our next Friday consolidated air shipment to ${order.destination_country_code}.`
              : order.items.some((item) => item.is_made_to_order)
                ? `Your made-to-order harvest is being prepared. Dispatch is planned by ${order.items.find((item) => item.is_made_to_order)?.made_to_order_dispatch_by ?? 'the estimated date shown below'}.`
              : 'Our village producers are preparing your fresh batch. You can track live dispatch anytime on our Track Order page.'}
          </p>
        )}

        {/* Order Items Summary */}
        <div className="mt-6 border-t border-frf-forest/10 pt-4">
          <ul className="divide-y divide-frf-forest/10 text-sm">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold text-frf-forest">{item.title}</p>
                  <p className="text-xs text-frf-forest/65">
                    {item.variant} × {item.quantity} ·{' '}
                    {item.batch_code ? (
                      <Link
                        href={`/batch/${item.batch_code}`}
                        className="inline-flex items-center gap-1 font-mono text-frf-terracotta underline"
                      >
                        <QrCode className="h-3 w-3" />
                        {item.batch_code}
                      </Link>
                    ) : (
                      <span className="text-frf-terracotta">
                        Harvest batch will be recorded before dispatch
                        {item.made_to_order_dispatch_by
                          ? ` · dispatch by ${item.made_to_order_dispatch_by}`
                          : ''}
                      </span>
                    )}
                  </p>
                </div>
                <p className="font-semibold tabular-nums">
                  {formatInrFromPaise(item.line_total_paise)}
                </p>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex justify-between border-t border-frf-forest/10 pt-3 font-bold text-frf-forest">
            <span>{isPaid ? 'Total Paid' : 'Order Total'}</span>
            <span className="font-heading text-lg tabular-nums">
              {formatInrFromPaise(order.grand_total_paise)}
            </span>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/shop"
            className="inline-flex min-h-11 items-center rounded-lg bg-frf-forest px-5 text-xs font-bold text-white hover:bg-frf-terracotta"
          >
            Continue Shopping
          </Link>
          <Link
            href={`/track?order_number=${encodeURIComponent(order.order_number)}`}
            className="inline-flex min-h-11 items-center rounded-lg border border-frf-forest/20 bg-white px-5 text-xs font-bold text-frf-forest hover:border-frf-terracotta"
          >
            Track Order Status
          </Link>
        </div>
      </div>
    </div>
  );
}
