'use client';

import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  QrCode,
  Settings,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { BrandedQrGraphic } from '@/components/store/branded-qr';
import { downloadUpiPaymentCardPng, downloadUpiQrSvg } from '@/lib/brand/upi-qr-export';
import {
  buildUpiDeepLink,
  isPlaceholderUpiId,
  MAX_UPI_AMOUNT_PAISE,
  parseRupeesToPaise,
  UPI_ID_REGEX,
} from '@/lib/settings/payment-links';
import { formatInrFromPaise } from '@/lib/tax/gst';

const AMOUNT_PRESETS_RUPEES = ['250', '500', '999', '1500', '2500'] as const;

export interface DynamicUpiQrGeneratorProps {
  configuredUpiId: string;
  configuredPayeeName: string;
  /** Shows a quick link to /admin/settings when rendered outside the Settings page. */
  showSettingsLink?: boolean;
  /** Optional heading override when embedded inside /admin/settings. */
  compactHeading?: boolean;
}

export function DynamicUpiQrGenerator({
  configuredUpiId,
  configuredPayeeName,
  showSettingsLink = false,
  compactHeading = false,
}: DynamicUpiQrGeneratorProps) {
  const [amountInput, setAmountInput] = useState('500');
  const [noteInput, setNoteInput] = useState('');
  const [showEmblem, setShowEmblem] = useState(true);
  const [copiedKey, setCopiedKey] = useState<'upi' | 'link' | null>(null);
  const [exportingPng, setExportingPng] = useState(false);

  const trimmedUpiId = configuredUpiId.trim();
  const trimmedPayee = configuredPayeeName.trim() || 'First Rain Farms';
  const isValidUpiId = UPI_ID_REGEX.test(trimmedUpiId);
  const isPlaceholder = isPlaceholderUpiId(trimmedUpiId);

  const parsedAmount = useMemo(() => {
    const cleaned = amountInput.trim();
    if (!cleaned) {
      return { paise: null as number | null, error: null as string | null };
    }
    const paise = parseRupeesToPaise(cleaned);
    if (paise === null) {
      return {
        paise: null,
        error: 'Enter a valid amount in ₹ (up to 2 decimal places, e.g. 499 or 1250.50).',
      };
    }
    if (paise > MAX_UPI_AMOUNT_PAISE) {
      return {
        paise: null,
        error: 'Standard UPI transactions are capped at ₹1,00,000 per payment.',
      };
    }
    return { paise, error: null };
  }, [amountInput]);

  const upiUri = useMemo(() => {
    if (!isValidUpiId) return '';
    return buildUpiDeepLink({
      upiId: trimmedUpiId,
      payeeName: trimmedPayee,
      amountPaise: parsedAmount.paise,
      note: noteInput.trim() || 'First Rain Farms Payment',
    });
  }, [isValidUpiId, trimmedUpiId, trimmedPayee, parsedAmount.paise, noteInput]);

  const canRenderQr = isValidUpiId && !parsedAmount.error && Boolean(upiUri);

  const whatsappShareUrl = useMemo(() => {
    if (!canRenderQr) return null;
    const amountLine = parsedAmount.paise
      ? `Amount: ${formatInrFromPaise(parsedAmount.paise)}\n`
      : '';
    const noteLine = noteInput.trim() ? `Reference: ${noteInput.trim()}\n` : '';
    const message = [
      `Namaste! Here are the UPI payment details for ${trimmedPayee}:`,
      `${amountLine}UPI ID: ${trimmedUpiId}`,
      noteLine.trim(),
      `Pay directly: ${upiUri}`,
    ]
      .filter(Boolean)
      .join('\n');
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  }, [canRenderQr, parsedAmount.paise, noteInput, trimmedPayee, trimmedUpiId, upiUri]);

  function copyValue(value: string, key: 'upi' | 'link') {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  async function handleDownloadPng() {
    if (!canRenderQr) return;
    setExportingPng(true);
    try {
      await downloadUpiPaymentCardPng({
        upiUri,
        upiId: trimmedUpiId,
        payeeName: trimmedPayee,
        amountPaise: parsedAmount.paise,
        note: noteInput.trim() || null,
        showEmblem,
      });
    } finally {
      setExportingPng(false);
    }
  }

  function handleDownloadSvg() {
    if (!canRenderQr) return;
    downloadUpiQrSvg({
      upiUri,
      upiId: trimmedUpiId,
      payeeName: trimmedPayee,
      amountPaise: parsedAmount.paise,
      note: noteInput.trim() || null,
      showEmblem: false,
    });
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-frf-forest/12 bg-white shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-frf-forest/10 bg-frf-cream/45 px-5 py-4">
        <div>
          <h2
            className={`flex items-center gap-2 font-heading font-bold text-frf-forest ${
              compactHeading ? 'text-base' : 'text-lg'
            }`}
          >
            <QrCode className="h-5 w-5 text-frf-terracotta" />
            Dynamic UPI QR Code Generator (Custom Amount)
          </h2>
          <p className="mt-0.5 text-xs text-frf-forest/70">
            Create instant scannable UPI QR codes pre-filled with any custom amount for WhatsApp
            orders, festival gift boxes, or farm counter payments.
          </p>
        </div>

        {showSettingsLink && (
          <Link
            href="/admin/settings#upi-settings"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
          >
            <Settings className="h-3.5 w-3.5" />
            Configure UPI ID
          </Link>
        )}
      </div>

      {isPlaceholder && (
        <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50/90 px-5 py-3 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            You are currently using the placeholder UPI ID (
            <code className="font-mono font-semibold">{trimmedUpiId}</code>). Update it to your
            real business UPI ID{' '}
            {showSettingsLink ? (
              <Link
                href="/admin/settings#upi-settings"
                className="font-semibold text-frf-terracotta underline"
              >
                in Store Settings
              </Link>
            ) : (
              'in the form above'
            )}{' '}
            before sharing QR codes with customers.
          </span>
        </div>
      )}

      <div className="grid gap-6 p-5 lg:grid-cols-12">
        {/* Left Controls */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-xl border border-frf-forest/10 bg-frf-ivory/75 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-frf-forest/55">
                  Active Store UPI ID
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-frf-forest">
                  {trimmedUpiId || 'Not configured'}
                </p>
                <p className="text-[11px] text-frf-forest/65">{trimmedPayee}</p>
              </div>
              {isValidUpiId && (
                <button
                  type="button"
                  onClick={() => copyValue(trimmedUpiId, 'upi')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest hover:border-frf-terracotta"
                >
                  {copiedKey === 'upi' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-frf-sage" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy UPI
                    </>
                  )}
                </button>
              )}
            </div>
            {!isValidUpiId && (
              <p className="mt-2 text-xs font-medium text-rose-700">
                Enter a valid UPI ID (e.g. firstrainfarms@okhdfcbank) to generate a scannable QR.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="custom-upi-amount"
              className="mb-1 block text-xs font-semibold text-frf-forest"
            >
              Custom Amount (₹ INR)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-heading text-sm font-bold text-frf-forest/60">
                ₹
              </span>
              <input
                id="custom-upi-amount"
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="Leave blank for open amount, or enter e.g. 1299.00"
                className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white pl-8 pr-3 font-mono text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
              />
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {AMOUNT_PRESETS_RUPEES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmountInput(preset)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    amountInput.trim() === preset
                      ? 'border-frf-forest bg-frf-forest text-frf-cream'
                      : 'border-frf-forest/15 bg-frf-ivory text-frf-forest hover:border-frf-terracotta'
                  }`}
                >
                  ₹{Number(preset).toLocaleString('en-IN')}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setAmountInput('')}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  amountInput.trim() === ''
                    ? 'border-frf-forest bg-frf-forest text-frf-cream'
                    : 'border-frf-forest/15 bg-white text-frf-forest/75 hover:border-frf-terracotta'
                }`}
              >
                Open Amount
              </button>
            </div>

            {parsedAmount.error && (
              <p className="mt-1.5 text-xs font-medium text-rose-700">{parsedAmount.error}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="custom-upi-note"
              className="mb-1 block text-xs font-semibold text-frf-forest"
            >
              Payment Reference / Note (Optional, max 50 chars)
            </label>
            <input
              id="custom-upi-note"
              type="text"
              maxLength={50}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="e.g. Order FRF-2026-000105 or Diwali Gift Box"
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-frf-forest/80">
              <input
                type="checkbox"
                checked={showEmblem}
                onChange={(e) => setShowEmblem(e.target.checked)}
                className="h-4 w-4 rounded border-frf-forest/30 accent-frf-terracotta"
              />
              Include First Rain Farms center emblem (ECC-H)
            </label>
          </div>

          {canRenderQr && (
            <div className="space-y-2.5 border-t border-frf-forest/10 pt-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={exportingPng}
                  onClick={handleDownloadPng}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  {exportingPng ? 'Preparing Card…' : 'Download Payment Card PNG'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:bg-frf-cream"
                >
                  <Download className="h-3.5 w-3.5" />
                  SVG
                </button>
                <button
                  type="button"
                  onClick={() => copyValue(upiUri, 'link')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta"
                >
                  {copiedKey === 'link' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-frf-sage" /> Link Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy UPI Link
                    </>
                  )}
                </button>
                {whatsappShareUrl && (
                  <a
                    href={whatsappShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-frf-sage/40 bg-frf-sage/10 px-3.5 text-xs font-semibold text-frf-forest transition-colors hover:bg-frf-sage hover:text-white"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Share on WhatsApp
                  </a>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg bg-frf-ivory/75 px-3 py-2 text-[11px]">
                <code className="truncate font-mono text-frf-forest/75">{upiUri}</code>
                <a
                  href={upiUri}
                  className="inline-flex shrink-0 items-center gap-1 font-semibold text-frf-terracotta hover:underline"
                >
                  Open App
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Right Live QR Preview Card */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-frf-forest/12 bg-frf-cream/55 p-5 lg:col-span-5">
          {canRenderQr ? (
            <>
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-frf-terracotta">
                {parsedAmount.paise ? 'Exact Amount Locked' : 'Open Amount QR'}
              </p>
              <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-frf-forest">
                {parsedAmount.paise ? formatInrFromPaise(parsedAmount.paise) : 'Any Amount'}
              </p>

              <div className="mt-4 rounded-3xl border border-frf-forest/10 bg-white p-5 shadow-sm">
                <BrandedQrGraphic
                  value={upiUri}
                  title={`Dynamic UPI QR — ${trimmedPayee}`}
                  background="white"
                  sizeClass="h-60 w-60 sm:h-64 sm:w-64"
                  showEmblem={showEmblem}
                  margin={4}
                />
              </div>

              <p className="mt-3 font-mono text-xs font-bold text-frf-forest">{trimmedUpiId}</p>
              <p className="mt-0.5 text-[11px] text-frf-forest/70">
                {trimmedPayee}
                {noteInput.trim() ? ` · ${noteInput.trim()}` : ''}
              </p>
              <p className="mt-2 text-[10px] font-medium uppercase tracking-wider text-frf-forest/50">
                GPay · PhonePe · Paytm · BHIM
              </p>
            </>
          ) : (
            <div className="py-10 text-center text-xs text-frf-forest/65">
              <QrCode className="mx-auto h-10 w-10 text-frf-forest/30" />
              <p className="mt-2 font-medium">Enter a valid UPI ID and amount to preview QR</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
