'use client';

import { CheckCircle2, Loader2, PauseCircle, PlayCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

interface MtoWindowQuickControlProps {
  productId: string;
  initialAvailableTotal: number;
  variantCount: number;
  compact?: boolean;
}

export function MtoWindowQuickControl({
  productId,
  initialAvailableTotal,
  variantCount,
  compact = false,
}: MtoWindowQuickControlProps) {
  const router = useRouter();
  const [availableTotal, setAvailableTotal] = useState(initialAvailableTotal);
  const [reopenCapacity, setReopenCapacity] = useState('20');
  const [busy, setBusy] = useState<'pause' | 'reopen' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const isOpen = availableTotal > 0;

  async function handlePause() {
    setBusy('pause');
    setFeedback(null);
    try {
      const res = await fetch(`/api/console/products/${encodeURIComponent(productId)}/mto-window`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pause' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        total_available?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setFeedback({ type: 'error', text: json.error ?? 'Could not pause harvest orders.' });
        return;
      }
      setAvailableTotal(json.total_available ?? 0);
      setFeedback({
        type: 'success',
        text: 'Paused taking new orders — shoppers now see a WhatsApp inquiry notice instead of Add to Cart.',
      });
      router.refresh();
    } catch {
      setFeedback({ type: 'error', text: 'Network error pausing harvest orders.' });
    } finally {
      setBusy(null);
    }
  }

  async function handleReopen() {
    const cap = Math.max(1, Math.min(100000, Math.round(Number(reopenCapacity) || 0)));
    if (!Number.isFinite(cap) || cap < 1) {
      setFeedback({ type: 'error', text: 'Enter at least 1 pack to resume orders.' });
      return;
    }

    setBusy('reopen');
    setFeedback(null);
    try {
      const res = await fetch(`/api/console/products/${encodeURIComponent(productId)}/mto-window`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reopen', capacity: cap }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        total_available?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setFeedback({ type: 'error', text: json.error ?? 'Could not resume harvest orders.' });
        return;
      }
      setAvailableTotal(json.total_available ?? cap * Math.max(1, variantCount));
      setFeedback({
        type: 'success',
        text: `Resumed taking orders — opened ${cap} packs per active size.`,
      });
      router.refresh();
    } catch {
      setFeedback({ type: 'error', text: 'Network error resuming harvest orders.' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      className={`rounded-xl border ${
        isOpen
          ? 'border-emerald-200 bg-emerald-50/60'
          : 'border-amber-300 bg-amber-50/75'
      } ${compact ? 'p-3.5' : 'p-4 shadow-2xs'}`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isOpen
                  ? 'bg-emerald-700 text-white'
                  : 'bg-amber-600 text-white'
              }`}
            >
              {isOpen ? (
                <>
                  <CheckCircle2 className="h-3 w-3" />
                  Taking Fresh Orders
                </>
              ) : (
                <>
                  <PauseCircle className="h-3 w-3" />
                  Not Taking Orders
                </>
              )}
            </span>
            <span className="font-mono text-xs font-semibold text-frf-forest/80">
              {isOpen
                ? `${availableTotal} pack${availableTotal === 1 ? '' : 's'} remaining across ${variantCount} size${variantCount === 1 ? '' : 's'}`
                : '0 packs open · Showing WhatsApp notice on storefront'}
            </span>
          </div>
          <p className="text-xs text-frf-forest/75">
            {isOpen
              ? 'Pause taking new orders anytime with 1 click — existing orders stay untouched while shoppers see a WhatsApp inquiry notice.'
              : 'Not taking online orders right now. Enter fresh pack capacity per size and click Resume Taking Orders when ready.'}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {isOpen ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handlePause()}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-frf-terracotta px-4 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-frf-forest disabled:opacity-50"
            >
              {busy === 'pause' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PauseCircle className="h-3.5 w-3.5" />
              )}
              {busy === 'pause' ? 'Pausing…' : 'Pause Taking Orders'}
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor={`mto-reopen-cap-${productId}`}>
                Packs per size
              </label>
              <input
                id={`mto-reopen-cap-${productId}`}
                type="number"
                min={1}
                max={100000}
                value={reopenCapacity}
                onChange={(e) => setReopenCapacity(e.target.value)}
                className="h-10 w-20 rounded-lg border border-frf-forest/20 bg-white px-2.5 font-mono text-xs font-semibold text-frf-forest focus:border-frf-forest focus:outline-none"
                title="Fresh packs to open per active size"
              />
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleReopen()}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-bold text-frf-cream shadow-2xs transition-colors hover:bg-frf-terracotta disabled:opacity-50"
              >
                {busy === 'reopen' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <PlayCircle className="h-3.5 w-3.5" />
                )}
                {busy === 'reopen' ? 'Opening…' : 'Resume Taking Orders'}
              </button>
            </div>
          )}
        </div>
      </div>

      {feedback && (
        <p
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mt-2.5 text-xs font-medium ${
            feedback.type === 'error' ? 'text-rose-700' : 'text-emerald-900'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}
