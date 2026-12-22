'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function AdminRefundForm({
  orderId,
  orderNumber,
  maxRefundablePaise,
}: {
  orderId: string;
  orderNumber: string;
  maxRefundablePaise: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amountRupees, setAmountRupees] = useState((maxRefundablePaise / 100).toFixed(2));
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const paise = Math.round(Number(amountRupees) * 100);
    if (!Number.isInteger(paise) || paise <= 0 || paise > maxRefundablePaise) {
      setMessage('Enter a valid amount up to the refundable balance.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/admin/refunds', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotency_key: `refund-${orderId}-${crypto.randomUUID().slice(0, 12)}`,
          order_id: orderId,
          requested_refund_paise: paise,
          reason,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; code?: string };
      if (!res.ok || !json.ok) {
        setMessage(
          json.code === 'STEP_UP_AUTH_REQUIRED'
            ? 'For security, please sign in again with Google before issuing a refund.'
            : (json.error ?? 'Refund failed'),
        );
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setMessage('Network error issuing refund.');
    } finally {
      setLoading(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-full border border-frf-terracotta/40 px-3 py-1 text-[11px] font-semibold text-frf-terracotta hover:bg-frf-terracotta hover:text-white"
      >
        Refund
      </button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-2 space-y-2 rounded-xl border border-frf-forest/15 bg-white p-3 text-left">
      <p className="text-[11px] font-semibold text-frf-forest">Refund {orderNumber}</p>
      <input
        type="number"
        step="0.01"
        min="0.01"
        max={(maxRefundablePaise / 100).toFixed(2)}
        value={amountRupees}
        onChange={(e) => setAmountRupees(e.target.value)}
        className="h-8 w-full rounded-lg border border-frf-forest/20 px-2 text-xs"
        required
      />
      <input
        type="text"
        minLength={4}
        maxLength={200}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (e.g. Broken jar claim)"
        className="h-8 w-full rounded-lg border border-frf-forest/20 px-2 text-xs"
        required
      />
      {message && <p className="text-[11px] text-frf-terracotta">{message}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={loading}
          className="rounded-full bg-frf-forest px-3 py-1 text-[11px] font-semibold text-frf-cream disabled:opacity-50"
        >
          {loading ? 'Processing…' : 'Confirm'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-full border border-frf-forest/20 px-3 py-1 text-[11px]"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
