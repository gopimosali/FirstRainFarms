'use client';

import { Check, Copy, Download, Share2 } from 'lucide-react';
import { useState } from 'react';
import { UpiAppLogos } from '@/components/payments/UpiAppLogos';
import { BrandedQrGraphic } from '@/components/store/branded-qr';
import { downloadUpiPaymentCardPng, shareUpiQrToApps } from '@/lib/brand/upi-qr-export';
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
  const [sharingQr, setSharingQr] = useState(false);
  const [shareHint, setShareHint] = useState<string | null>(null);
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
    // Also copy UPI ID silently so if an app strips pre-filled web amounts, customer can paste in 1 tap
    void navigator.clipboard?.writeText(upiId).catch(() => undefined);
    setShareHint(
      `Opening ${appName} with ${formatInrFromPaise(amountPaise)}… UPI ID (${upiId}) is also copied if your app asks to paste.`,
    );
  }

  async function handleShareQrToUpiApp() {
    setShareHint(null);
    setSharingQr(true);
    try {
      const outcome = await shareUpiQrToApps({
        upiUri: effectiveUri,
        upiId,
        payeeName,
        amountPaise,
        note: qrNote,
        filenameBase: orderNumber ? `upi-${orderNumber}` : 'firstrainfarms-upi-payment',
      });
      if (outcome === 'downloaded') {
        setShareHint(
          'QR image saved — open GPay, PhonePe, or Paytm and choose “Scan from Gallery” to pay.',
        );
      } else if (outcome === 'failed') {
        setShareHint('Could not prepare QR image. Please copy the UPI ID below to pay.');
      }
    } finally {
      setSharingQr(false);
    }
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
    <div className="space-y-5">
      {/* Mobile-First Same-Phone UPI Actions (top of card so phone shoppers don't scroll past QR) */}
      <div className="space-y-3 sm:hidden">
        <div className="rounded-2xl border border-frf-forest/12 bg-frf-ivory/80 p-3.5">
          <p className="text-center text-[11px] font-bold uppercase tracking-wider text-frf-forest/70">
            Tap your UPI app to pay {formatInrFromPaise(amountPaise)}
          </p>
          <div className="mt-2.5">
            <UpiAppLogos upiUri={effectiveUri} onSelectApp={handleLaunchUpiApp} />
          </div>
        </div>

        <button
          type="button"
          disabled={sharingQr}
          onClick={() => void handleShareQrToUpiApp()}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-frf-forest px-5 text-xs font-bold text-frf-cream shadow-sm transition-colors hover:bg-frf-terracotta disabled:opacity-60"
        >
          <Share2 className="h-4 w-4" />
          {sharingQr
            ? 'Preparing QR for UPI App…'
            : `Share QR to UPI App (${formatInrFromPaise(amountPaise)})`}
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleCopyUpi}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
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
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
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

        {shareHint && (
          <p
            role="status"
            className="rounded-xl border border-frf-sage/30 bg-emerald-50/70 px-3 py-2 text-center text-[11px] font-medium text-frf-forest"
          >
            {shareHint}
          </p>
        )}
      </div>

      {/* Spacious Centered QR Hero Stage */}
      <div className="flex flex-col items-center rounded-2xl border border-frf-forest/10 bg-frf-ivory/85 px-5 py-6 sm:px-8 sm:py-9">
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
        <div className="mt-3">
          <UpiAppLogos upiUri={effectiveUri} onSelectApp={handleLaunchUpiApp} />
        </div>
      </div>

      {/* Official UPI ID + Actions */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-frf-forest/10 bg-frf-ivory/75 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-frf-forest/55">
              Official UPI ID · {payeeName}
            </p>
            <p className="mt-0.5 break-all font-mono text-sm font-bold text-frf-forest">{upiId}</p>
          </div>
          <button
            type="button"
            onClick={handleCopyUpi}
            aria-label="Copy UPI ID"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-frf-forest/20 bg-white px-4 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
          >
            {copiedUpi ? (
              <>
                <Check className="h-3.5 w-3.5 text-frf-sage" /> Copied UPI
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> Copy UPI ID
              </>
            )}
          </button>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            disabled={sharingQr}
            onClick={() => void handleShareQrToUpiApp()}
            className="hidden min-h-11 w-full items-center justify-center gap-2 rounded-full bg-frf-forest px-5 text-xs font-bold text-frf-cream shadow-sm transition-colors hover:bg-frf-terracotta disabled:opacity-60 sm:inline-flex"
          >
            <Share2 className="h-3.5 w-3.5" />
            {sharingQr ? 'Preparing QR…' : 'Share QR to UPI App'}
          </button>

          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadQr}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-frf-forest/20 bg-white px-5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:bg-frf-cream/60 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5 text-frf-terracotta" />
            {downloading ? 'Preparing QR Card…' : 'Save QR Image (Scan from Gallery)'}
          </button>
        </div>

        {shareHint && (
          <p
            role="status"
            className="hidden rounded-xl border border-frf-sage/30 bg-emerald-50/70 px-3 py-2 text-center text-[11px] font-medium text-frf-forest sm:block"
          >
            {shareHint}
          </p>
        )}

        {paymentNote && (
          <p className="text-center text-[11px] leading-relaxed text-frf-forest/65">
            {paymentNote}
          </p>
        )}
      </div>
    </div>
  );
}
