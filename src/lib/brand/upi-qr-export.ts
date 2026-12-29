'use client';

import { BRAND_QR_COLORS, buildBrandedQrSvg } from '@/lib/brand/qr';
import { formatInrFromPaise } from '@/lib/tax/gst';

export interface UpiQrExportInput {
  upiUri: string;
  upiId: string;
  payeeName: string;
  amountPaise?: number | null;
  note?: string | null;
  showEmblem?: boolean;
  filenameBase?: string;
}

function triggerDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function sanitizeFilename(base: string): string {
  return (
    base
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'firstrainfarms-upi-qr'
  );
}

/**
 * Downloads a standalone crisp vector SVG of the dynamic UPI QR code.
 */
export function downloadUpiQrSvg(input: UpiQrExportInput): void {
  const qr = buildBrandedQrSvg(input.upiUri, {
    background: BRAND_QR_COLORS.white,
    foreground: BRAND_QR_COLORS.forest,
    reserveCenterEmblem: false,
    margin: 4,
    title: `UPI Payment QR — ${input.payeeName}`,
  });
  const blob = new Blob([qr.svg], { type: 'image/svg+xml;charset=utf-8' });
  const amountSuffix =
    input.amountPaise && input.amountPaise > 0
      ? `-${(Math.round(input.amountPaise) / 100).toFixed(2).replace('.', '_')}`
      : '';
  const name = sanitizeFilename(input.filenameBase ?? `firstrainfarms-upi${amountSuffix}`);
  triggerDownload(blob, `${name}.svg`);
}

/**
 * Renders a share-ready First Rain Farms UPI Payment Card PNG (1080×1360)
 * suitable for WhatsApp, gallery QR scanning in GPay/PhonePe/Paytm, and counter display.
 */
export async function downloadUpiPaymentCardPng(input: UpiQrExportInput): Promise<void> {
  const width = 1080;
  const height = 1360;
  const qrBoxSize = 720;
  const showEmblem = input.showEmblem ?? true;

  const qr = buildBrandedQrSvg(input.upiUri, {
    background: BRAND_QR_COLORS.white,
    foreground: BRAND_QR_COLORS.forest,
    reserveCenterEmblem: showEmblem,
    margin: 4,
    title: `UPI Payment QR — ${input.payeeName}`,
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Warm Cream outer card background
  ctx.fillStyle = BRAND_QR_COLORS.cream;
  ctx.fillRect(0, 0, width, height);

  // Forest green top banner
  ctx.fillStyle = BRAND_QR_COLORS.forest;
  ctx.fillRect(0, 0, width, 180);

  // Header brand typography
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F4EEE1';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText(input.payeeName || 'First Rain Farms', width / 2, 92);

  ctx.fillStyle = '#C98A4B';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('SCAN & PAY VIA ANY UPI APP', width / 2, 138);

  // Amount pill / heading
  const hasAmount = typeof input.amountPaise === 'number' && input.amountPaise > 0;
  ctx.fillStyle = BRAND_QR_COLORS.forest;
  ctx.font = 'bold 62px Georgia, serif';
  ctx.fillText(
    hasAmount ? formatInrFromPaise(Math.round(input.amountPaise!)) : 'Enter Amount in UPI App',
    width / 2,
    270,
  );

  // Crisp white QR frame
  const qrX = (width - qrBoxSize) / 2;
  const qrY = 315;
  ctx.fillStyle = BRAND_QR_COLORS.white;
  ctx.strokeStyle = 'rgba(30, 63, 50, 0.16)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(qrX - 24, qrY - 24, qrBoxSize + 48, qrBoxSize + 48, 32);
  ctx.fill();
  ctx.stroke();

  const svgBlob = new Blob([qr.svg], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);
  try {
    const qrImg = await loadImage(svgUrl);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrImg, qrX, qrY, qrBoxSize, qrBoxSize);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }

  // Optional circular emblem inside ECC-H safe cutout
  if (showEmblem && qr.emblemRatio > 0) {
    try {
      const emblemImg = await loadImage('/brand/logos/logo-circular-icon.webp');
      const emblemPx = Math.round(((qr.moduleCount * qr.emblemRatio) / qr.viewBoxSize) * qrBoxSize);
      const cx = qrX + qrBoxSize / 2;
      const cy = qrY + qrBoxSize / 2;
      const radius = emblemPx / 2;

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 6, 0, Math.PI * 2);
      ctx.fillStyle = BRAND_QR_COLORS.white;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(emblemImg, cx - radius, cy - radius, emblemPx, emblemPx);
      ctx.restore();
    } catch {
      // Keep clean QR if logo load fails
    }
  }

  // UPI ID + Note footer
  ctx.fillStyle = BRAND_QR_COLORS.forest;
  ctx.font = 'bold 34px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(input.upiId.trim(), width / 2, 1130);

  if (input.note?.trim()) {
    ctx.fillStyle = '#A65A38';
    ctx.font = '600 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(input.note.trim().slice(0, 56), width / 2, 1185);
  }

  ctx.fillStyle = 'rgba(30, 63, 50, 0.72)';
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('GPay  ·  PhonePe  ·  Paytm  ·  BHIM  ·  Amazon Pay', width / 2, 1265);

  ctx.fillStyle = 'rgba(30, 63, 50, 0.5)';
  ctx.font = 'italic 20px Georgia, serif';
  ctx.fillText('FirstRainFarms.com · Life Grows Here, Naturally.', width / 2, 1315);

  const amountSuffix = hasAmount
    ? `-${(Math.round(input.amountPaise!) / 100).toFixed(2).replace('.', '_')}`
    : '';
  const name = sanitizeFilename(input.filenameBase ?? `firstrainfarms-upi${amountSuffix}`);

  await new Promise<void>((resolve) => {
    canvas.toBlob((blob) => {
      if (blob) {
        triggerDownload(blob, `${name}.png`);
      }
      resolve();
    }, 'image/png');
  });
}

/**
 * Renders an ultra-high-contrast, scanner-optimized square PNG (`1024×1024`,
 * pure `#000000` on `#FFFFFF`, generous quiet zone, no center logo obstruction)
 * specifically tuned for instant decoding when shared directly to GPay, PhonePe,
 * Paytm, BHIM, or Amazon Pay via the mobile Share Sheet.
 */
export async function renderUpiAppShareQrPngBlob(input: UpiQrExportInput): Promise<Blob | null> {
  const width = 1024;
  const height = 1140;
  const qrSize = 860;

  const qr = buildBrandedQrSvg(input.upiUri, {
    background: '#FFFFFF',
    foreground: '#000000',
    reserveCenterEmblem: false,
    margin: 5,
    title: `UPI Payment QR — ${input.payeeName}`,
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  const svgBlob = new Blob([qr.svg], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);
  try {
    const qrImg = await loadImage(svgUrl);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrImg, (width - qrSize) / 2, 56, qrSize, qrSize);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }

  const hasAmount = typeof input.amountPaise === 'number' && input.amountPaise > 0;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1E3F32';
  ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    hasAmount
      ? `${input.payeeName || 'First Rain Farms'} · ${formatInrFromPaise(Math.round(input.amountPaise!))}`
      : input.payeeName || 'First Rain Farms',
    width / 2,
    986,
  );

  ctx.fillStyle = '#4B5563';
  ctx.font = '600 28px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(input.upiId.trim(), width / 2, 1042);

  if (input.note?.trim()) {
    ctx.fillStyle = '#A65A38';
    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(input.note.trim().slice(0, 56), width / 2, 1094);
  }

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export type ShareUpiQrOutcome = 'shared' | 'downloaded' | 'cancelled' | 'failed';

/**
 * Shares a scanner-optimized UPI QR PNG directly via the native mobile Share Sheet
 * (`navigator.share({ files })`), allowing shoppers to send the QR straight into
 * GPay, PhonePe, Paytm, BHIM, or Amazon Pay on the same phone.
 * Gracefully falls back to downloading the PNG when Web Share with files is unsupported.
 */
export async function shareUpiQrToApps(input: UpiQrExportInput): Promise<ShareUpiQrOutcome> {
  const blob = await renderUpiAppShareQrPngBlob(input);
  if (!blob) return 'failed';

  const hasAmount = typeof input.amountPaise === 'number' && input.amountPaise > 0;
  const amountSuffix = hasAmount
    ? `-${(Math.round(input.amountPaise!) / 100).toFixed(2).replace('.', '_')}`
    : '';
  const name = sanitizeFilename(input.filenameBase ?? `firstrainfarms-upi${amountSuffix}`);
  const filename = `${name}.png`;
  const amountLabel = hasAmount ? formatInrFromPaise(Math.round(input.amountPaise!)) : '';

  const canUseFileShare =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined';

  if (canUseFileShare) {
    const file = new File([blob], filename, { type: 'image/png' });
    const supported =
      typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : true;
    if (supported) {
      try {
        await navigator.share({
          files: [file],
          title: amountLabel
            ? `Pay ${amountLabel} — ${input.payeeName || 'First Rain Farms'}`
            : `Pay ${input.payeeName || 'First Rain Farms'} via UPI`,
          text: amountLabel
            ? `UPI QR to pay ${amountLabel} to ${input.payeeName || 'First Rain Farms'} (${input.upiId})`
            : `UPI QR for ${input.payeeName || 'First Rain Farms'} (${input.upiId})`,
        });
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled';
        }
        // Fall through to PNG download if share failed on an older WebView
      }
    }
  }

  triggerDownload(blob, filename);
  return 'downloaded';
}
