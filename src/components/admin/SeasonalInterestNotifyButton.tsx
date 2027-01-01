'use client';

import { Bell, CheckCircle2, Mail, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function SeasonalInterestNotifyButton({
  productId,
  productTitle,
  pendingCount,
}: {
  productId: string;
  productTitle: string;
  pendingCount: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [customNote, setCustomNote] = useState('');
  const [busyMode, setBusyMode] = useState<'send_email' | 'mark_notified_only' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  async function triggerNotify(mode: 'send_email' | 'mark_notified_only') {
    setBusyMode(mode);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/seasonal-interest/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: productId,
          mode,
          custom_note: customNote.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setFeedback({
          kind: 'error',
          text: data.error ?? 'Could not notify waiting buyers right now.',
        });
        return;
      }
      setFeedback({
        kind: 'success',
        text: data.message ?? 'Waiting buyers notified.',
      });
      setCustomNote('');
      router.refresh();
    } catch {
      setFeedback({ kind: 'error', text: 'Network error while notifying interested buyers.' });
    } finally {
      setBusyMode(null);
    }
  }

  if (!open) {
    return (
      <div className="flex flex-col items-end gap-1">
        <button
          type="button"
          onClick={() => {
            setFeedback(null);
            setOpen(true);
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-frf-forest px-3 text-[11px] font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
        >
          <Bell className="h-3.5 w-3.5" />
          Notify {pendingCount} Waiting
        </button>
        {feedback && (
          <p
            className={`text-[11px] font-medium ${
              feedback.kind === 'success' ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="w-full max-w-md rounded-xl border border-frf-forest/18 bg-frf-cream/65 p-3 text-left">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-frf-forest">
            Notify {pendingCount} waiting buyer{pendingCount === 1 ? '' : 's'}
          </p>
          <p className="text-[11px] text-frf-forest/70">{productTitle}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close notify panel"
          className="rounded-md p-1 text-frf-forest/60 hover:bg-white hover:text-frf-forest"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <textarea
        rows={2}
        maxLength={400}
        value={customNote}
        onChange={(e) => setCustomNote(e.target.value)}
        placeholder="Optional farm note (e.g. First harvest batch ships Friday from village orchards)…"
        className="mt-2 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5 py-1.5 text-xs text-frf-forest placeholder:text-frf-forest/45 focus:border-frf-terracotta focus:outline-none"
      />

      {feedback && (
        <p
          className={`mt-2 text-[11px] font-medium ${
            feedback.kind === 'success' ? 'text-emerald-700' : 'text-rose-700'
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busyMode !== null}
          onClick={() => triggerNotify('send_email')}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-frf-forest px-3 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta disabled:opacity-55"
        >
          <Mail className="h-3.5 w-3.5" />
          {busyMode === 'send_email' ? 'Sending Emails…' : 'Send Harvest-Open Emails'}
        </button>
        <button
          type="button"
          disabled={busyMode !== null}
          onClick={() => triggerNotify('mark_notified_only')}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream disabled:opacity-55"
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-frf-sage" />
          {busyMode === 'mark_notified_only' ? 'Marking…' : 'Mark Notified Only'}
        </button>
      </div>
    </div>
  );
}
