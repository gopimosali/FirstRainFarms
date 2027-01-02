'use client';

import { Check, ChevronLeft, ChevronRight, Share, X, ZoomIn, ZoomOut } from 'lucide-react';
import Image from 'next/image';
import { parseAsString, useQueryState } from 'nuqs';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  formatCompactVariantLabel,
  getDefaultStorefrontVariant,
} from '@/lib/catalog/availability';
import { type StorefrontProduct } from '@/lib/catalog/types';

interface PdpImageGalleryProps {
  product: StorefrontProduct;
}

export function PdpImageGallery({ product }: PdpImageGalleryProps) {
  const [variantSku] = useQueryState('variant_sku', parseAsString);

  // Deduplicate product gallery images + any variant-specific images
  const images = useMemo(() => {
    const seen = new Set<string>();
    const list: { url: string; label: string }[] = [];

    product.imageUrls.forEach((url, idx) => {
      const clean = url?.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        list.push({
          url: clean,
          label: idx === 0 ? product.title : `${product.title} — view ${idx + 1}`,
        });
      }
    });

    for (const v of product.variants) {
      const clean = v.imageUrl?.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        list.push({
          url: clean,
          label: `${product.title} — ${v.label}`,
        });
      }
    }

    if (list.length === 0) {
      list.push({
        url: 'https://cdn.firstrainfarms.com/banners/category-ghee-oils-spices.webp',
        label: product.title,
      });
    }

    return list;
  }, [product]);

  const selectedVariant = getDefaultStorefrontVariant(product.variants, variantSku);

  // Track manual thumbnail selection scoped to current variantSku so changing variant
  // naturally jumps to that variant's own image without needing setState-in-useEffect.
  const [manualSelection, setManualSelection] = useState<{
    sku: string | null;
    url: string | null;
  }>({ sku: null, url: null });

  const activeUrl = useMemo(() => {
    if (
      manualSelection.sku === (variantSku ?? null) &&
      manualSelection.url &&
      images.some((img) => img.url === manualSelection.url)
    ) {
      return manualSelection.url;
    }
    const variantImg = selectedVariant?.imageUrl?.trim();
    if (variantImg && images.some((img) => img.url === variantImg)) {
      return variantImg;
    }
    return images[0]!.url;
  }, [images, manualSelection, selectedVariant, variantSku]);

  const activeIndex = Math.max(
    0,
    images.findIndex((img) => img.url === activeUrl),
  );
  const activeImage = images[activeIndex] ?? images[0]!;

  // Desktop hover-zoom state
  const [hoverZoom, setHoverZoom] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });

  // Full-view lightbox modal state
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);

  // Share button feedback state
  const [copiedShare, setCopiedShare] = useState(false);

  const selectByIndex = useCallback(
    (idx: number) => {
      const wrapped = ((idx % images.length) + images.length) % images.length;
      const target = images[wrapped];
      if (!target) return;
      setManualSelection({ sku: variantSku ?? null, url: target.url });
      setLightboxZoomed(false);
    },
    [images, variantSku],
  );

  // Keyboard navigation when full-view lightbox is open
  useEffect(() => {
    if (!lightboxOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
        setLightboxZoomed(false);
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        selectByIndex(activeIndex + 1);
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        selectByIndex(activeIndex - 1);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, activeIndex, images.length, selectByIndex]);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    setZoomOrigin({ x, y });
  }

  async function handleShare() {
    if (typeof window === 'undefined') return;
    const shareUrl = window.location.href;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${product.title} — First Rain Farms`,
          text: product.subtitle,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share unavailable — fall back to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Ignore clipboard failures on non-HTTPS contexts
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-start sm:gap-4">
        {/* Vertical Left Thumbnail Rail (Desktop) / Horizontal Strip (Mobile) */}
        {images.length > 1 && (
          <div
            role="tablist"
            aria-label="Product gallery thumbnails"
            className="no-scrollbar flex flex-row gap-2 overflow-x-auto pb-1 sm:max-h-[520px] sm:w-[68px] sm:shrink-0 sm:flex-col sm:overflow-x-visible sm:overflow-y-auto sm:pb-0"
          >
            {images.map((img, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={img.url}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={`View image ${idx + 1} of ${images.length}`}
                  onClick={() => selectByIndex(idx)}
                  onMouseEnter={() => selectByIndex(idx)}
                  className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border bg-frf-cream/40 transition-all ${
                    isSelected
                      ? 'border-frf-forest ring-2 ring-frf-forest/20'
                      : 'border-stone-200 hover:border-frf-terracotta/70'
                  }`}
                >
                  <Image
                    src={img.url}
                    alt={img.label}
                    fill
                    sizes="64px"
                    className="object-cover"
                  />
                </button>
              );
            })}
          </div>
        )}

        {/* Main Clean White Studio Showcase */}
        <div className="flex-1">
          <div className="relative overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-2xs">
            {/* Top-Right Share Button */}
            <button
              type="button"
              onClick={handleShare}
              aria-label="Share this product"
              className="absolute right-3 top-3 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full border border-stone-200/90 bg-white/95 text-stone-700 shadow-2xs transition hover:border-frf-terracotta hover:text-frf-terracotta"
            >
              {copiedShare ? (
                <Check className="h-4 w-4 text-frf-sage" />
              ) : (
                <Share className="h-4 w-4" />
              )}
            </button>

            {copiedShare && (
              <span
                role="status"
                className="absolute right-14 top-4 z-20 rounded-full bg-frf-forest px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs"
              >
                Link copied
              </span>
            )}

            {/* Main Image Canvas with Subtle Desktop Hover Zoom & Click-to-Full-View */}
            <div
              onClick={() => {
                setLightboxZoomed(false);
                setLightboxOpen(true);
              }}
              onMouseEnter={() => setHoverZoom(true)}
              onMouseLeave={() => setHoverZoom(false)}
              onMouseMove={handleMouseMove}
              role="button"
              tabIndex={0}
              aria-label={`Open full view of ${activeImage.label}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setLightboxZoomed(false);
                  setLightboxOpen(true);
                }
              }}
              className="relative aspect-[5/4] w-full cursor-zoom-in overflow-hidden bg-frf-cream/30"
            >
              <Image
                src={activeImage.url}
                alt={activeImage.label}
                fill
                priority
                quality={95}
                sizes="(max-width: 1024px) 100vw, 44vw"
                style={
                  hoverZoom
                    ? {
                        transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                        transform: 'scale(1.85)',
                      }
                    : undefined
                }
                className="object-cover transition-transform duration-200 ease-out motion-reduce:transform-none"
              />
            </div>

            {/* Mobile Prev / Next Quick Arrows + Counter */}
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous product photo"
                  onClick={(e) => {
                    e.stopPropagation();
                    selectByIndex(activeIndex - 1);
                  }}
                  className="absolute left-2.5 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-stone-200 bg-white/90 text-stone-700 shadow-2xs transition hover:border-frf-terracotta hover:text-frf-terracotta sm:hidden"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next product photo"
                  onClick={(e) => {
                    e.stopPropagation();
                    selectByIndex(activeIndex + 1);
                  }}
                  className="absolute right-2.5 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-stone-200 bg-white/90 text-stone-700 shadow-2xs transition hover:border-frf-terracotta hover:text-frf-terracotta sm:hidden"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <span className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-full bg-stone-900/65 px-2.5 py-0.5 text-[11px] font-medium text-white sm:hidden">
                  {activeIndex + 1} / {images.length}
                </span>
              </>
            )}
          </div>

          {/* Click to see full view caption */}
          <div className="mt-2 text-center">
            <button
              type="button"
              onClick={() => {
                setLightboxZoomed(false);
                setLightboxOpen(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-frf-forest/75 transition hover:text-frf-terracotta hover:underline"
            >
              <ZoomIn className="h-3.5 w-3.5" />
              Tap or click to see full view
            </button>
          </div>
        </div>
      </div>

      {/* Freshly Picked Callout (Made-to-Order) — placed outside flex-col-reverse so thumbnails stay directly under the main photo on mobile */}
      {selectedVariant?.isMadeToOrder && (
        <div className="rounded-2xl border border-frf-terracotta/25 bg-frf-cream/75 px-4 py-3.5 text-xs leading-relaxed text-frf-forest">
          <p className="font-bold text-frf-terracotta">Freshly picked after you order</p>
          <p className="mt-1">
            Not kept in storage — picked fresh from the farm once your order is confirmed and
            dispatched within{' '}
            {(selectedVariant.madeToOrderDispatchDays ?? 1) === 1
              ? '24 hours'
              : `${selectedVariant.madeToOrderDispatchDays} days`}
            .{' '}
            {(selectedVariant.madeToOrderAvailable ?? 0) > 0
              ? `${selectedVariant.madeToOrderAvailable} pack${selectedVariant.madeToOrderAvailable === 1 ? '' : 's'} available right now.`
              : `${formatCompactVariantLabel(selectedVariant.label)} is out of stock.`}
          </p>
        </div>
      )}

      {/* Full-View Lightbox Dialog */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${product.title} full-size gallery`}
          className="fixed inset-0 z-50 flex flex-col bg-stone-950/90 backdrop-blur-xs"
          onClick={() => {
            setLightboxOpen(false);
            setLightboxZoomed(false);
          }}
        >
          {/* Top Lightbox Header */}
          <div
            className="flex items-center justify-between px-4 py-3 text-white sm:px-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{product.title}</p>
              <p className="text-xs text-stone-300">
                Image {activeIndex + 1} of {images.length}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLightboxZoomed((z) => !z)}
                aria-label={lightboxZoomed ? 'Zoom out' : 'Zoom in'}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                {lightboxZoomed ? (
                  <>
                    <ZoomOut className="h-4 w-4" />
                    Reset
                  </>
                ) : (
                  <>
                    <ZoomIn className="h-4 w-4" />
                    Zoom
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxOpen(false);
                  setLightboxZoomed(false);
                }}
                aria-label="Close full view"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Center Full-Size White Canvas */}
          <div
            className="relative flex flex-1 items-center justify-center px-4 py-2 sm:px-14"
            onClick={(e) => e.stopPropagation()}
          >
            {images.length > 1 && (
              <button
                type="button"
                aria-label="Previous image"
                onClick={() => selectByIndex(activeIndex - 1)}
                className="absolute left-3 top-1/2 z-20 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-md transition hover:bg-white sm:left-6"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            <div
              onClick={() => setLightboxZoomed((z) => !z)}
              className={`relative h-[68vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white shadow-2xl ${
                lightboxZoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
              }`}
            >
              <div
                className={`relative h-full w-full transition-transform duration-200 ${
                  lightboxZoomed ? 'scale-150' : 'scale-100'
                }`}
              >
                <Image
                  src={activeImage.url}
                  alt={activeImage.label}
                  fill
                  quality={95}
                  sizes="90vw"
                  className="object-contain p-4 sm:p-8"
                />
              </div>
            </div>

            {images.length > 1 && (
              <button
                type="button"
                aria-label="Next image"
                onClick={() => selectByIndex(activeIndex + 1)}
                className="absolute right-3 top-1/2 z-20 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-md transition hover:bg-white sm:right-6"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Bottom Lightbox Thumbnail Rail */}
          {images.length > 1 && (
            <div
              className="flex justify-center gap-2 overflow-x-auto px-4 pb-5 pt-2"
              onClick={(e) => e.stopPropagation()}
            >
              {images.map((img, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={img.url}
                    type="button"
                    aria-label={`Select image ${idx + 1}`}
                    onClick={() => selectByIndex(idx)}
                    className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 bg-white p-0.5 transition ${
                      isSelected
                        ? 'border-frf-ochre opacity-100'
                        : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <Image
                      src={img.url}
                      alt={img.label}
                      fill
                      sizes="56px"
                      className="object-contain p-0.5"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
