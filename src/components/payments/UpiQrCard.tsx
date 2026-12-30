'use client';

import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';
import { UpiAppLogos } from '@/components/payments/UpiAppLogos';
import { BrandedQrGraphic } from '@/components/store/branded-qr';
import { downloadUpiPaymentCardPng } from '@/lib/brand/upi-qr-export';
import { buildUpiDeepLink } from '@/lib/settings/payment-links';
import { formatInrFromPaise } from '@/lib/tax/gst';

export interface UpiQrCardProps {
  upiId: string;
  payeeName: string;
  amountPaise: number;
  orderNumber?: string;
  note?: string;
  upiDeepLink?: string;
  paymentNote?: string;
}

export function UpiQrCard({
  upiId,
  payeeName,
  amountPaise,
  orderNumber,
  note,
  upiDeepLink,
  paymentNote,
}: UpiQrCardProps) {
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [launchHint, setLaunchHint] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const effectiveUri =
    upiDeepLink ||
    buildUpiDeepLink({
      upiId,
      payeeName,
      amountPaise,
      orderNumber,
      note,
    });

  const qrNote = note?.trim() || (orderNumber ? `Order ${orderNumber}` : undefined);
  const exactRupeesText =
    amountPaise % 100 === 0 ? String(amountPaise / 100) : (amountPaise / 100).toFixed(2);

  function handleCopyUpi() {
    void navigator.clipboard?.writeText(upiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 1800);
  }

  function handleCopyAmount() {
    void navigator.clipboard?.writeText(exactRupeesText);
    setCopiedAmount(true);
    setTimeout(() => setCopiedAmount(false), 1800);
  }

  function handleLaunchUpiApp(appName: string) {
    // Also copy UPI ID silently so if an app asks to paste, it's ready in 1 tap
    void navigator.clipboard?.writeText(upiId).catch(() => undefined);
    setLaunchHint(
      `Opening ${appName} with ${formatInrFromPaise(amountPaise)}… UPI ID copied as backup.`,
    );
  }

  async function handleDownloadQr() {
    setDownloading(true);
    try {
      await downloadUpiPaymentCardPng({
        upiUri: effectiveUri,
        upiId,
        payeeName,
        amountPaise,
        note: qrNote,
        showEmblem: true,
        filenameBase: orderNumber ? `upi-${orderNumber}` : 'firstrainfarms-upi-payment',
      });
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Mobile-First Quick UPI App Launchers (shown above QR on phones only — never duplicated) */}
      <div className="rounded-2xl border border-frf-forest/12 bg-frf-ivory/80 p-3.5 sm:hidden">
        <p className="text-center text-[11px] font-bold uppercase tracking-wider text-frf-forest/70">
          Tap your UPI app to pay {formatInrFromPaise(amountPaise)}
        </p>
        <div className="mt-2.5">
          <UpiAppLogos upiUri={effectiveUri} onSelectApp={handleLaunchUpiApp} />
        </div>
        <p className="mt-2 text-center text-[11px] text-frf-forest/65">
          Tap an app installed on this phone, or copy the UPI ID below.
        </p>
        {launchHint && (
          <p
            role="status"
            className="mt-2.5 rounded-xl border border-frf-sage/30 bg-emerald-50/70 px-3 py-2 text-center text-[11px] font-medium text-frf-forest"
          >
            {launchHint}
          </p>
        )}
      </div>

      {/* Centered QR Stage */}
      <div className="flex flex-col items-center rounded-2xl border border-frf-forest/10 bg-frf-ivory/85 px-5 py-6 sm:px-8 sm:py-8">
        <div className="rounded-3xl border border-frf-forest/12 bg-white p-4 shadow-sm sm:p-6">
          <BrandedQrGraphic
            value={effectiveUri}
            title={`UPI QR for ${payeeName} — ${formatInrFromPaise(amountPaise)}`}
            background="white"
            sizeClass="h-52 w-52 sm:h-64 sm:w-64"
            showEmblem={true}
            margin={4}
          />
        </div>

        <p className="mt-4 text-center text-xs font-semibold text-frf-forest">
          Scan with any UPI app —{' '}
          <span className="font-mono text-frf-terracotta">{formatInrFromPaise(amountPaise)}</span>{' '}
          is pre-filled
        </p>
        <div className="mt-3 hidden sm:block">
          <UpiAppLogos />
        </div>
      </div>

      {/* Official UPI ID + Copy Actions (Single Non-Redundant Row) */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 rounded-xl border border-frf-forest/10 bg-frf-ivory/75 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-frf-forest/55">
              Official UPI ID · {payeeName}
            </p>
            <p className="mt-0.5 break-all font-mono text-sm font-bold text-frf-forest">{upiId}</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopyUpi}
              aria-label="Copy UPI ID"
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-frf-forest/20 bg-white px-4 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta sm:flex-initial"
            >
              {copiedUpi ? (
                <>
                  <Check className="h-3.5 w-3.5 text-frf-sage" /> Copied UPI
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-frf-terracotta" /> Copy UPI ID
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleCopyAmount}
              aria-label={`Copy exact amount ₹${exactRupeesText}`}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-frf-forest/20 bg-white px-4 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta sm:flex-initial"
            >
              {copiedAmount ? (
                <>
                  <Check className="h-3.5 w-3.5 text-frf-sage" /> Copied ₹{exactRupeesText}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-frf-terracotta" /> Copy ₹{exactRupeesText}
                </>
              )}
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={downloading}
          onClick={handleDownloadQr}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-frf-forest/20 bg-white px-5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:bg-frf-cream/60 disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5 text-frf-terracotta" />
          {downloading ? 'Preparing QR Card…' : 'Save QR Image'}
        </button>

        {paymentNote && (
          <p className="text-center text-[11px] leading-relaxed text-frf-forest/65">
            {paymentNote}
          </p>
        )}
      </div>
    </div>
  );
}
