'use client';

import { Check, Copy, Loader2, MessageCircle, Share2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

interface ShareCartButtonProps {
  disabled?: boolean;
  compact?: boolean;
  variant?: 'block' | 'pill';
}

export function ShareCartButton({
  disabled,
  compact = false,
  variant = 'block',
}: ShareCartButtonProps) {
  const destinationCountry = useDeliveryContextStore((s) => s.destination_country_code);
  const cartItems = useCartDrawerStore((s) => s.items);
  const cartSignature = useMemo(
    () =>
      `${destinationCountry}|${cartItems
        .map((i) => `${i.variant_id}:${i.quantity}`)
        .sort()
        .join(',')}`,
    [cartItems, destinationCountry],
  );
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [shareState, setShareState] = useState<{ url: string; signature: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<{ left: number; width: number } | null>(null);

  // Automatically invalidate displayed link if cart items or country change while open
  const shareUrl = shareState && shareState.signature === cartSignature ? shareState.url : null;
  const isPill = variant === 'pill';

  const computePopoverCoords = useCallback(() => {
    if (typeof window === 'undefined' || !wrapperRef.current) return null;
    const rect = wrapperRef.current.getBoundingClientRect();
    const edgePadding = 16;
    const width = Math.min(320, Math.max(240, window.innerWidth - edgePadding * 2));
    const rightAlignedLeft = rect.right - width;
    const clampedViewportLeft = Math.max(
      edgePadding,
      Math.min(rightAlignedLeft, window.innerWidth - edgePadding - width),
    );
    return {
      left: Math.round(clampedViewportLeft - rect.left),
      width: Math.round(width),
    };
  }, []);

  // Dismiss pill popover on Escape / outside click, and re-clamp on viewport resize
  useEffect(() => {
    if (!isPill || !shareUrl) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setShareState(null);
    }
    function handlePointerDown(e: MouseEvent | TouchEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setShareState(null);
      }
    }
    function handleResize() {
      setPopoverCoords(computePopoverCoords());
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [isPill, shareUrl, computePopoverCoords]);

  async function handleShare() {
    // Toggle closed cleanly if pill popover is already open for the exact same cart
    if (isPill && shareUrl) {
      setShareState(null);
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/cart/share', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destination_country_code: destinationCountry }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        share_url?: string;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.share_url) {
        setError(data.error ?? 'Could not create a shareable cart link right now.');
        return;
      }

      if (variant === 'pill') {
        setPopoverCoords(computePopoverCoords());
      }
      setShareState({ url: data.share_url, signature: cartSignature });

      if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
        await navigator.clipboard.writeText(data.share_url).catch(() => undefined);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      setError('Network error creating share link.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCopyAgain() {
    if (!shareUrl) return;
    await navigator.clipboard?.writeText(shareUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const whatsappHref = shareUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `Here is my First Rain Farms basket — you can open it and checkout directly: ${shareUrl}`,
      )}`
    : null;

  const shareCard = shareUrl ? (
    <div
      style={
        isPill && popoverCoords
          ? { left: `${popoverCoords.left}px`, width: `${popoverCoords.width}px` }
          : undefined
      }
      className={
        isPill
          ? 'absolute left-0 top-full z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-frf-forest/15 bg-white p-3 text-left shadow-lg sm:w-80'
          : 'rounded-xl border border-frf-forest/15 bg-white p-2.5 text-left'
      }
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-frf-forest/60">
          Shareable Cart Link (valid 7 days)
        </p>
        {isPill && (
          <button
            type="button"
            aria-label="Close share link popover"
            onClick={() => setShareState(null)}
            className="-mr-1.5 -mt-1.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-frf-forest/55 hover:bg-frf-cream hover:text-frf-forest"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <p className="mt-1 truncate font-mono text-[11px] text-frf-forest">{shareUrl}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void handleCopyAgain()}
          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-frf-cream px-3 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream-dark"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-700" />
              <span>Copied!</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy Link</span>
            </>
          )}
        </button>
        {whatsappHref && (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-frf-forest px-3 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>WhatsApp</span>
          </a>
        )}
      </div>
    </div>
  ) : null;

  return (
    <div ref={wrapperRef} className={isPill ? 'relative inline-flex flex-col items-start' : 'space-y-2'}>
      <button
        type="button"
        disabled={disabled || loading}
        aria-expanded={isPill ? Boolean(shareUrl) : undefined}
        onClick={() => void handleShare()}
        className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-frf-forest/20 bg-white font-semibold text-frf-forest transition hover:border-frf-terracotta hover:text-frf-terracotta disabled:cursor-not-allowed disabled:opacity-45 ${
          isPill
            ? 'min-h-11 px-3.5 text-xs sm:px-4'
            : compact
              ? 'min-h-10 w-full px-4 text-xs'
              : 'min-h-11 w-full px-5 text-xs'
        }`}
      >
        {loading ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Creating link…</span>
          </>
        ) : (
          <>
            <Share2 className="h-3.5 w-3.5 text-frf-terracotta" />
            <span>{isPill ? 'Share Cart' : shareUrl ? 'Create Fresh Share Link' : 'Share Cart Link'}</span>
          </>
        )}
      </button>

      {error && (
        <p role="alert" className="mt-1 text-center text-[11px] font-medium text-rose-800">
          {error}
        </p>
      )}

      {shareCard}
    </div>
  );
}
