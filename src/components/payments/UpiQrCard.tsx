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

  const qrNote = note?.trim() || (orderNumber ? `Order ${orderNumber}` : undefined);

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
    <div className="grid gap-5 sm:grid-cols-12 sm:items-center">
      {/* Dynamic Scannable QR */}
      <div className="flex flex-col items-center sm:col-span-5">
        <div className="rounded-2xl border border-frf-forest/12 bg-white p-3.5 shadow-sm">
          <BrandedQrGraphic
            value={effectiveUri}
            title={`UPI QR for ${payeeName} — ${formatInrFromPaise(amountPaise)}`}
            background="white"
            sizeClass="h-48 w-48 sm:h-44 sm:w-44"
            showEmblem={true}
            margin={4}
          />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-frf-forest/55">
          <span>GPay</span>
          <span>·</span>
          <span>PhonePe</span>
          <span>·</span>
          <span>Paytm</span>
          <span>·</span>
          <span>BHIM</span>
        </div>
      </div>

      {/* UPI ID, Amount Lock & Actions */}
      <div className="flex flex-col justify-between space-y-3.5 sm:col-span-7">
        <div className="rounded-xl border border-frf-forest/10 bg-frf-ivory/80 px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-frf-forest/55">
                Official UPI ID
              </p>
              <p className="mt-0.5 break-all font-mono text-sm font-bold text-frf-forest">
                {upiId}
              </p>
              <p className="mt-0.5 text-xs text-frf-forest/70">{payeeName}</p>
            </div>
            <button
              type="button"
              onClick={handleCopyUpi}
              aria-label="Copy UPI ID"
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-frf-forest/15 bg-white px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
            >
              {copiedUpi ? (
                <>
                  <Check className="h-3.5 w-3.5 text-frf-sage" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy
                </>
              )}
            </button>
          </div>
        </div>

        {/* Mobile-first Primary UPI App Launch + Save QR */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <a
            href={effectiveUri}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-frf-forest px-5 text-xs font-bold text-frf-cream shadow-sm transition-colors hover:bg-frf-terracotta sm:hidden"
          >
            <Smartphone className="h-4 w-4" />
            Pay {formatInrFromPaise(amountPaise)} in UPI App
          </a>

          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadQr}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-frf-forest/20 bg-white px-4 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:bg-frf-cream/60 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5 text-frf-terracotta" />
            {downloading ? 'Preparing QR Card…' : 'Save QR Image for Gallery Scan'}
          </button>
        </div>

        <div className="space-y-1 text-[11px] leading-relaxed text-frf-forest/70">
          <p>
            Amount (<strong>{formatInrFromPaise(amountPaise)}</strong>) and order reference are
            pre-filled automatically when you scan.
          </p>
          {paymentNote && <p className="text-frf-forest/60">{paymentNote}</p>}
        </div>
      </div>
    </div>
  );
}
