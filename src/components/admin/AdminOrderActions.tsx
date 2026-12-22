'use client';

import { CheckCircle2, FileText, MessageCircle, Truck, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AdminRefundForm } from '@/components/admin/AdminRefundForm';
import { buildWhatsAppLink } from '@/lib/settings/payment-links';
import { formatInrFromPaise } from '@/lib/tax/gst';

const COURIER_PRESETS = [
  'India Post (Speed Post)',
  'DTDC',
  'Blue Dart',
  'Delhivery',
  'Local Farm Rider',
  'DHL Express',
  'FedEx International',
];

export interface AdminOrderActionsProps {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerPhoneE164: string;
  grandTotalPaise: number;
  refundedTotalPaise: number;
  paymentStatus: string;
  fulfillmentStatus: string;
  submittedUtr: string | null;
  invoiceNumber: string | null;
  courierName: string | null;
  awbCode: string | null;
  trackingUrl: string | null;
  canVerifyPayment: boolean;
  canFulfill: boolean;
  canRefund: boolean;
}

const REFUNDABLE = new Set(['PAID', 'PARTIALLY_REFUNDED', 'PAID_REFUND_REQUIRED']);
const READY_TO_SHIP = new Set(['UNFULFILLED', 'BATCHED_FOR_EXPORT', 'PACKING', 'READY_TO_SHIP']);

export function AdminOrderActions(props: AdminOrderActionsProps) {
  const router = useRouter();
  const [panel, setPanel] = useState<'none' | 'confirm' | 'ship'>('none');
  const [utr, setUtr] = useState(props.submittedUtr ?? '');
  const [channel, setChannel] = useState<'MANUAL_UPI' | 'MANUAL_BANK'>('MANUAL_UPI');
  const [courier, setCourier] = useState('India Post (Speed Post)');
  const [awb, setAwb] = useState('');
  const [trackUrl, setTrackUrl] = useState('');
  const [shipCostRupees, setShipCostRupees] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remainingRefundable = Math.max(0, props.grandTotalPaise - props.refundedTotalPaise);

  async function callApi(path: string, body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error ?? 'Operation failed.');
        return;
      }
      setPanel('none');
      router.refresh();
    } catch {
      setError('Network error. Please retry.');
    } finally {
      setBusy(false);
    }
  }

  function handleConfirmPayment(e: React.FormEvent) {
    e.preventDefault();
    void callApi('/api/admin/orders/confirm-payment', {
      order_id: props.orderId,
      utr_reference: utr.trim(),
      payment_channel: channel,
    });
  }

  function handleCancelUnpaid() {
    if (!window.confirm(`Cancel unpaid order ${props.orderNumber} and release reserved stock?`)) {
      return;
    }
    void callApi('/api/admin/orders/cancel-unpaid', {
      order_id: props.orderId,
      reason: 'Cancelled by admin (payment not received)',
    });
  }

  function handleDispatch(e: React.FormEvent) {
    e.preventDefault();
    const costPaise = Math.max(0, Math.round((Number(shipCostRupees) || 0) * 100));
    void callApi('/api/admin/orders/dispatch', {
      order_id: props.orderId,
      courier_name: courier.trim(),
      awb_code: awb.trim(),
      tracking_url: trackUrl.trim(),
      shipping_cost_paise: costPaise,
    });
  }

  function handleMarkDelivered() {
    if (!window.confirm(`Mark order ${props.orderNumber} as DELIVERED?`)) return;
    void callApi('/api/admin/orders/deliver', {
      order_id: props.orderId,
    });
  }

  // Context-aware 1-click WhatsApp update message for the customer
  const whatsAppText = (() => {
    if (props.paymentStatus === 'PENDING') {
      return `Hi ${props.customerName}, thank you for your First Rain Farms order ${props.orderNumber} (${formatInrFromPaise(props.grandTotalPaise)}). Please reply with your UPI/Bank UTR screenshot once paid so we can pack your fresh village order right away!`;
    }
    if (props.fulfillmentStatus === 'SHIPPED') {
      return `Hi ${props.customerName}, your First Rain Farms order ${props.orderNumber} has been dispatched via ${props.courierName ?? 'our courier'}! Tracking AWB: ${props.awbCode ?? 'N/A'}${props.trackingUrl ? ` · Track here: ${props.trackingUrl}` : ''}.`;
    }
    if (props.fulfillmentStatus === 'DELIVERED') {
      return `Hi ${props.customerName}, your First Rain Farms order ${props.orderNumber} has been delivered! Hope your family loves the fresh village harvest. Reply anytime if you need help.`;
    }
    return `Hi ${props.customerName}, payment is confirmed for your First Rain Farms order ${props.orderNumber}${props.invoiceNumber ? ` (Invoice ${props.invoiceNumber})` : ''}! We are carefully packing your jars now and will share tracking once dispatched.`;
  })();

  const whatsAppHref = buildWhatsAppLink(props.customerPhoneE164, whatsAppText);

  return (
    <div className="space-y-2 text-right">
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {props.canVerifyPayment && (props.paymentStatus === 'PENDING' || props.paymentStatus === 'EXPIRED') && (
          <button
            type="button"
            onClick={() => setPanel(panel === 'confirm' ? 'none' : 'confirm')}
            className="inline-flex items-center gap-1 rounded-full bg-frf-forest px-3 py-1.5 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Confirm Paid
          </button>
        )}

        {props.canVerifyPayment && props.paymentStatus === 'PENDING' && (
          <button
            type="button"
            disabled={busy}
            onClick={handleCancelUnpaid}
            className="inline-flex items-center gap-1 rounded-full border border-frf-forest/25 px-2.5 py-1.5 text-[11px] font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta disabled:opacity-50"
          >
            <XCircle className="h-3.5 w-3.5" />
            Cancel
          </button>
        )}

        {props.canFulfill &&
          (props.paymentStatus === 'PAID' || props.paymentStatus === 'PARTIALLY_REFUNDED') &&
          READY_TO_SHIP.has(props.fulfillmentStatus) && (
            <button
              type="button"
              onClick={() => setPanel(panel === 'ship' ? 'none' : 'ship')}
              className="inline-flex items-center gap-1 rounded-full bg-frf-terracotta px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-frf-forest"
            >
              <Truck className="h-3.5 w-3.5" />
              Ship Manually
            </button>
          )}

        {props.canFulfill &&
          (props.paymentStatus === 'PAID' || props.paymentStatus === 'PARTIALLY_REFUNDED') &&
          props.fulfillmentStatus === 'SHIPPED' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleMarkDelivered}
              className="inline-flex items-center gap-1 rounded-full bg-frf-sage px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-frf-forest disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Mark Delivered
            </button>
          )}

        {props.invoiceNumber && (
          <a
            href={`/api/admin/orders/${props.orderId}/invoice`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-full border border-frf-forest/20 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-frf-forest hover:border-frf-forest"
          >
            <FileText className="h-3 w-3" />
            Invoice
          </a>
        )}

        <a
          href={whatsAppHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-full border border-frf-sage/40 bg-frf-sage/10 px-2.5 py-1.5 text-[11px] font-semibold text-frf-forest hover:bg-frf-sage hover:text-white"
        >
          <MessageCircle className="h-3 w-3" />
          WhatsApp
        </a>

        {props.canRefund && REFUNDABLE.has(props.paymentStatus) && remainingRefundable > 0 && (
          <AdminRefundForm
            orderId={props.orderId}
            orderNumber={props.orderNumber}
            maxRefundablePaise={remainingRefundable}
          />
        )}
      </div>

      {error && <p className="text-[11px] font-medium text-frf-terracotta">{error}</p>}

      {panel === 'confirm' && (
        <form
          onSubmit={handleConfirmPayment}
          className="mt-2 space-y-2 rounded-xl border border-frf-forest/20 bg-white p-3 text-left shadow-xs"
        >
          <p className="text-[11px] font-bold text-frf-forest">
            Verify UPI / Bank Payment for {props.orderNumber}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as 'MANUAL_UPI' | 'MANUAL_BANK')}
              className="h-8 rounded-lg border border-frf-forest/20 bg-white px-2 text-xs"
            >
              <option value="MANUAL_UPI">UPI Transfer</option>
              <option value="MANUAL_BANK">Bank IMPS / NEFT</option>
            </select>
            <input
              type="text"
              required
              minLength={4}
              maxLength={60}
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="12-digit UPI / Bank Reference"
              className="h-8 rounded-lg border border-frf-forest/20 px-2 font-mono text-xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-frf-forest px-3.5 py-1.5 text-[11px] font-semibold text-frf-cream disabled:opacity-50"
            >
              {busy ? 'Confirming…' : 'Confirm PAID & Issue GST Invoice'}
            </button>
            <button
              type="button"
              onClick={() => setPanel('none')}
              className="rounded-full border border-frf-forest/20 px-3 py-1.5 text-[11px]"
            >
              Close
            </button>
          </div>
        </form>
      )}

      {panel === 'ship' && (
        <form
          onSubmit={handleDispatch}
          className="mt-2 space-y-2 rounded-xl border border-frf-forest/20 bg-white p-3 text-left shadow-xs"
        >
          <p className="text-[11px] font-bold text-frf-forest">
            Dispatch {props.orderNumber} Manually
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <input
                type="text"
                list={`couriers-${props.orderId}`}
                required
                value={courier}
                onChange={(e) => setCourier(e.target.value)}
                placeholder="Courier name"
                className="h-8 w-full rounded-lg border border-frf-forest/20 px-2 text-xs"
              />
              <datalist id={`couriers-${props.orderId}`}>
                {COURIER_PRESETS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <input
              type="text"
              required
              minLength={3}
              value={awb}
              onChange={(e) => setAwb(e.target.value)}
              placeholder="Courier Tracking Number"
              className="h-8 rounded-lg border border-frf-forest/20 px-2 font-mono text-xs"
            />
            <input
              type="url"
              value={trackUrl}
              onChange={(e) => setTrackUrl(e.target.value)}
              placeholder="Tracking URL (optional https://...)"
              className="h-8 rounded-lg border border-frf-forest/20 px-2 text-xs"
            />
            <input
              type="number"
              min="0"
              step="1"
              value={shipCostRupees}
              onChange={(e) => setShipCostRupees(e.target.value)}
              placeholder="Courier cost (₹)"
              className="h-8 rounded-lg border border-frf-forest/20 px-2 text-xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-frf-terracotta px-3.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save Tracking & Mark Shipped'}
            </button>
            <button
              type="button"
              onClick={() => setPanel('none')}
              className="rounded-full border border-frf-forest/20 px-3 py-1.5 text-[11px]"
            >
              Close
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
