'use client';

import { Download, ExternalLink, Info, QrCode } from 'lucide-react';
import { useState } from 'react';
import { CopySnippetButton } from '@/components/store/brand-kit-interactive';
import { BrandedQrGraphic } from '@/components/store/branded-qr';
import { BRAND_QR_COLORS, buildBrandedQrSvg } from '@/lib/brand/qr';

export interface BrandQrItem {
  id: string;
  name: string;
  eyebrow: string;
  url: string;
  displayUrl: string;
  filenameBase: string;
  usage: string;
  note?: string;
}

type QrSurface = 'cream' | 'white';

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

export function BrandQrKit({ items }: { items: BrandQrItem[] }) {
  const [surface, setSurface] = useState<QrSurface>('cream');
  const [busyId, setBusyId] = useState<string | null>(null);

  const bgHex = surface === 'white' ? BRAND_QR_COLORS.white : BRAND_QR_COLORS.cream;

  function handleDownloadSvg(item: BrandQrItem) {
    // Pure standalone vector (no external image ref) so Illustrator / print RIPs open cleanly
    const qr = buildBrandedQrSvg(item.url, {
      background: bgHex,
      foreground: BRAND_QR_COLORS.forest,
      reserveCenterEmblem: false,
      margin: 4,
      title: `${item.name} — First Rain Farms`,
    });
    const blob = new Blob([qr.svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `${item.filenameBase}-${surface}.svg`);
  }

  async function handleDownloadPng(item: BrandQrItem) {
    setBusyId(item.id);
    try {
      const sizePx = 1024;
      const qr = buildBrandedQrSvg(item.url, {
        background: bgHex,
        foreground: BRAND_QR_COLORS.forest,
        reserveCenterEmblem: true,
        margin: 4,
        title: `${item.name} — First Rain Farms`,
      });

      const canvas = document.createElement('canvas');
      canvas.width = sizePx;
      canvas.height = sizePx;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, sizePx, sizePx);

      const svgBlob = new Blob([qr.svg], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      try {
        const qrImg = await loadImage(svgUrl);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(qrImg, 0, 0, sizePx, sizePx);
      } finally {
        URL.revokeObjectURL(svgUrl);
      }

      // Composite centered First Rain Farms circular emblem cleanly inside the ECC-H cutout
      try {
        const emblemImg = await loadImage('/brand/logos/logo-circular-icon.webp');
        const emblemPx = Math.round(((qr.moduleCount * qr.emblemRatio) / qr.viewBoxSize) * sizePx);
        const half = sizePx / 2;
        const radius = emblemPx / 2;

        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.beginPath();
        ctx.arc(half, half, radius + 6, 0, Math.PI * 2);
        ctx.fillStyle = bgHex;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(half, half, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(emblemImg, half - radius, half - radius, emblemPx, emblemPx);
        ctx.restore();
      } catch {
        // Fallback: keep clean QR without emblem if browser blocks image draw
      }

      await new Promise<void>((resolve) => {
        canvas.toBlob((blob) => {
          if (blob) {
            triggerDownload(blob, `${item.filenameBase}-${surface}-1024px.png`);
          }
          resolve();
        }, 'image/png');
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Surface selector bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-frf-forest/12 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center gap-2 text-xs text-frf-forest/80">
          <QrCode className="h-4 w-4 text-frf-terracotta" />
          <span>
            Generated with <strong>High (30%) error correction</strong> for reliable scanning on
            kraft pouches, glass jars, and thank-you cards.
          </span>
        </div>

        <div
          role="group"
          aria-label="QR background surface"
          className="inline-flex rounded-xl border border-frf-forest/15 bg-frf-cream/55 p-1 text-xs font-semibold"
        >
          <button
            type="button"
            onClick={() => setSurface('cream')}
            className={`inline-flex min-h-10 items-center rounded-lg px-3.5 transition-colors ${
              surface === 'cream'
                ? 'bg-frf-forest text-frf-cream shadow-2xs'
                : 'text-frf-forest/75 hover:text-frf-forest'
            }`}
          >
            Cream (#F4EEE1)
          </button>
          <button
            type="button"
            onClick={() => setSurface('white')}
            className={`inline-flex min-h-10 items-center rounded-lg px-3.5 transition-colors ${
              surface === 'white'
                ? 'bg-frf-forest text-frf-cream shadow-2xs'
                : 'text-frf-forest/75 hover:text-frf-forest'
            }`}
          >
            White (#FFFFFF)
          </button>
        </div>
      </div>

      {/* QR Asset Cards */}
      <div className="grid gap-6 md:grid-cols-3">
        {items.map((item) => {
          const isExporting = busyId === item.id;
          return (
            <article
              key={item.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-frf-forest/12 bg-white shadow-2xs"
            >
              <div
                className={`flex flex-col items-center justify-center border-b border-frf-forest/10 px-6 py-7 ${
                  surface === 'white' ? 'bg-frf-ivory/70' : 'bg-frf-cream/55'
                }`}
              >
                <BrandedQrGraphic
                  value={item.url}
                  title={`${item.name} QR Code`}
                  background={surface}
                  sizeClass="h-48 w-48 shadow-sm"
                  margin={3}
                />
                <span className="mt-3 font-mono text-[11px] font-semibold text-frf-forest/70">
                  {item.displayUrl}
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-frf-terracotta">
                    {item.eyebrow}
                  </p>
                  <h3 className="mt-1 font-heading text-base font-bold text-frf-forest">
                    {item.name}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-frf-forest/80">{item.usage}</p>
                  {item.note && (
                    <p className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-frf-ochre/30 bg-frf-cream/60 px-2.5 py-2 text-[11px] leading-snug text-frf-forest/80">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-frf-terracotta" />
                      <span>{item.note}</span>
                    </p>
                  )}
                </div>

                <div className="mt-5 space-y-2 pt-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => handleDownloadPng(item)}
                      className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:opacity-60"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {isExporting ? 'Preparing...' : 'PNG (1024px)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadSvg(item)}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:bg-frf-cream"
                    >
                      <Download className="h-3.5 w-3.5" />
                      SVG
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <CopySnippetButton
                      value={item.url}
                      label="Copy URL"
                      copiedLabel="URL Copied"
                      className="min-h-10 px-3 text-[11px]"
                    />
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-1 px-2 text-[11px] font-semibold text-frf-forest/70 hover:text-frf-terracotta"
                    >
                      Test Link
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Print Sizing Guidance */}
      <div className="rounded-2xl border border-frf-forest/12 bg-frf-cream/55 px-5 py-4 text-xs leading-relaxed text-frf-forest/80">
        <strong className="text-frf-forest">Print Specs:</strong> Print at minimum{' '}
        <strong>22 mm × 22 mm</strong> on flat jar labels and kraft pouches (at least{' '}
        <strong>30 mm</strong> on textured paper or curved bottles). Always keep the Forest Green (
        <code className="font-mono">#1E3F32</code>) contrast on a light Cream or White ground — never
        invert dark-background QR codes for print.
      </div>
    </div>
  );
}
