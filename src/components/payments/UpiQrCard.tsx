'use client';

import { Check, Copy, Download, Smartphone } from 'lucide-react';
import { useState } from 'react';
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

  const qrNote =
    note?.trim() || (orderNumber ? `Order ${orderNumber}` : undefined);

  function handleCopyUpi() {
    void navigator.clipboard?.writeText(upiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 1800);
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
    <div className="rounded-xl border border-frf-forest/12 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-frf-forest">
          <Smartphone className="h-4 w-4 text-frf-terracotta" />
          Scan &amp; Pay via UPI (GPay / PhonePe / Paytm / BHIM)
        </p>
        <span className="rounded-full bg-frf-cream px-2.5 py-0.5 text-[11px] font-bold text-frf-forest tabular-nums">
          Pre-filled: {formatInrFromPaise(amountPaise)}
        </span>
      </div>

      <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-start">
        {/* Dynamic Scannable UPI QR Code */}
        <div className="flex shrink-0 flex-col items-center rounded-2xl border border-frf-forest/12 bg-frf-ivory/75 p-3">
          <BrandedQrGraphic
            value={effectiveUri}
            title={`UPI QR for ${payeeName} — ${formatInrFromPaise(amountPaise)}`}
            background="white"
            sizeClass="h-48 w-48"
            showEmblem={true}
            margin={4}
          />
          <p className="mt-2 text-center text-[11px] font-semibold text-frf-forest/75">
            Scan with any UPI app
          </p>
        </div>

        {/* UPI Details & Actions */}
        <div className="flex w-full flex-1 flex-col justify-between space-y-3">
          <div className="rounded-lg bg-frf-ivory px-3.5 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-frf-forest/55">
              UPI ID
            </p>
            <p className="mt-0.5 break-all font-mono text-sm font-bold text-frf-forest">{upiId}</p>
            <p className="mt-0.5 text-xs text-frf-forest/70">{payeeName}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopyUpi}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3.5 text-xs font-bold text-frf-forest transition-colors hover:border-frf-terracotta"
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

            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadQr}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3.5 text-xs font-bold text-frf-forest transition-colors hover:border-frf-terracotta disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {downloading ? 'Saving…' : 'Save QR Image'}
            </button>

            <a
              href={effectiveUri}
              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-bold text-white transition-colors hover:bg-frf-terracotta sm:hidden"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Open UPI App ({formatInrFromPaise(amountPaise)})
            </a>
          </div>

          {paymentNote && <p className="text-[11px] leading-relaxed text-frf-forest/70">{paymentNote}</p>}
          <p className="text-[11px] text-frf-forest/55">
            On one phone? Tap <strong>Save QR Image</strong> and choose &ldquo;Upload from
            Gallery&rdquo; inside GPay, PhonePe, or Paytm.
          </p>
        </div>
      </div>
    </div>
  );
}
