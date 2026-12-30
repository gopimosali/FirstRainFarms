'use client';

import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Loader2,
  MessageCircle,
  Sprout,
  Truck,
  XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { buildWhatsAppLink } from '@/lib/settings/payment-links';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { addDaysIso } from '@/lib/time/ist';

const COURIER_PRESETS = [
  'Shiprocket',
  'India Post (Speed Post)',
  'DTDC',
  'Blue Dart',
  'Delhivery',
  'DHL Express',
  'FedEx International',
];

function suggestTrackingUrl(courierName: string, awbCode: string): string {
  const c = courierName.toLowerCase();
  const awb = encodeURIComponent(awbCode.trim());
  if (!awb) return '';
  if (c.includes('shiprocket')) return `https://shiprocket.co/tracking/${awb}`;
  if (c.includes('delhivery')) return `https://www.delhivery.com/track/package/${awb}`;
  if (c.includes('dtdc')) return `https://www.dtdc.in/tracking.asp`;
  if (c.includes('india post'))
    return `https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx`;
  if (c.includes('blue dart')) return `https://www.bluedart.com/tracking`;
  return '';
}

export interface PendingMtoItem {
  id: string;
  vendorOrderId?: string;
  productTitle: string;
  variantLabel: string;
  sku: string;
  quantity: number;
  shelfLifeDays: number;
  dispatchBy: string | null;
  isPastDispatchBy: boolean;
  suggestedBatchCode: string;
  defaultHarvestDate: string;
  defaultExpiryDate: string;
}

export interface OrderVendorSubOrderSummary {
  id: string;
  subOrderNumber: string;
  vendorName: string;
  fulfillmentMode: string;
  fulfillmentStatus: string;
  itemCount: number;
}

export interface AdminOrderActionsProps {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerPhoneE164: string;
  grandTotalPaise: number;
  walletUsedPaise?: number;
  amountDuePaise?: number;
  refundedTotalPaise: number;
  paymentStatus: string;
  fulfillmentStatus: string;
  submittedUtr: string | null;
  manualPaymentMarkedPaid?: boolean;
  cancelledByAdmin?: boolean;
  submittedUtrAtLabel?: string | null;
  razorpayPaymentId: string | null;
  invoiceNumber: string | null;
  courierName: string | null;
  awbCode: string | null;
  trackingUrl: string | null;
  shipmentProvider?: string | null;
  assignedDispatchMode?: 'MANUAL' | 'SHIPROCKET' | null;
  shippingDistanceKm?: number | null;
  pendingMtoItems: PendingMtoItem[];
  vendorOrders?: OrderVendorSubOrderSummary[];
  canVerifyPayment: boolean;
  canFulfill: boolean;
  canRefund: boolean;
}

const REFUNDABLE = new Set(['PAID', 'PARTIALLY_REFUNDED', 'PAID_REFUND_REQUIRED']);
const READY_TO_SHIP = new Set([
  'UNFULFILLED',
  'BATCHED_FOR_EXPORT',
  'PACKING',
  'READY_TO_SHIP',
  'PARTIALLY_SHIPPED',
]);
const DISPATCHED_OR_CLOSED = new Set(['SHIPPED', 'DELIVERED', 'RTO', 'CANCELLED']);

function cleanErrorMessage(raw: string): string {
  return raw.replace(/^[A-Z0-9_]+:\s*/, '');
}

interface MtoDraft {
  batchCode: string;
  harvestDate: string;
  expiryDate: string;
  delayApproved: boolean;
}

export function AdminOrderActions(props: AdminOrderActionsProps) {
  const router = useRouter();
  const isPaid = props.paymentStatus === 'PAID' || props.paymentStatus === 'PARTIALLY_REFUNDED';
  const hasPendingMto = isPaid && props.pendingMtoItems.length > 0;
  const vendorOrders = props.vendorOrders ?? [];
  const isMultiVendor = vendorOrders.length > 1;
  const unshippedVendorOrders = vendorOrders.filter(
    (vo) => !DISPATCHED_OR_CLOSED.has(vo.fulfillmentStatus),
  );
  const shippedVendorOrders = vendorOrders.filter((vo) => vo.fulfillmentStatus === 'SHIPPED');
  const canDispatchNow =
    props.canFulfill &&
    isPaid &&
    (vendorOrders.length > 0
      ? unshippedVendorOrders.length > 0
      : READY_TO_SHIP.has(props.fulfillmentStatus));
  const canMarkDeliveredNow =
    props.canFulfill &&
    isPaid &&
    (vendorOrders.length > 0
      ? shippedVendorOrders.length > 0
      : props.fulfillmentStatus === 'SHIPPED');

  const defaultDispatchType: 'LOCAL_RIDER' | 'COURIER' =
    props.assignedDispatchMode === 'SHIPROCKET' ? 'COURIER' : 'LOCAL_RIDER';
  const [panel, setPanel] = useState<
    'none' | 'confirm' | 'harvest' | 'ship' | 'deliver' | 'refund'
  >('none');
  const [selectedDispatchVoId, setSelectedDispatchVoId] = useState<string>('');
  const [selectedDeliverVoId, setSelectedDeliverVoId] = useState<string>('');
  const [utr, setUtr] = useState(props.submittedUtr ?? '');
  const [dispatchType, setDispatchType] = useState<'LOCAL_RIDER' | 'COURIER'>(defaultDispatchType);
  const [riderName, setRiderName] = useState('Local Farm Rider');
  const [riderPhone, setRiderPhone] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [courier, setCourier] = useState('Shiprocket');
  const [awb, setAwb] = useState('');
  const [trackUrl, setTrackUrl] = useState('');
  const [shipCostRupees, setShipCostRupees] = useState('0');
  const remainingRefundable = Math.max(0, props.grandTotalPaise - props.refundedTotalPaise);
  const [refundRupees, setRefundRupees] = useState((remainingRefundable / 100).toFixed(2));
  const [refundReason, setRefundReason] = useState('');

  const [mtoDrafts, setMtoDrafts] = useState<Record<string, MtoDraft>>(() => {
    const initial: Record<string, MtoDraft> = {};
    for (const item of props.pendingMtoItems) {
      initial[item.id] = {
        batchCode: item.suggestedBatchCode,
        harvestDate: item.defaultHarvestDate,
        expiryDate: item.defaultExpiryDate,
        delayApproved: false,
      };
    }
    return initial;
  });

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedUtr, setCopiedUtr] = useState(false);

  const busy = busyKey !== null;

  async function handleCopyUtr() {
    if (!props.submittedUtr) return;
    try {
      await navigator.clipboard.writeText(props.submittedUtr);
      setCopiedUtr(true);
      window.setTimeout(() => setCopiedUtr(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts; user can still select-all
    }
  }

  async function callApi(
    key: string,
    path: string,
    body: Record<string, unknown>,
    options?: { closePanel?: boolean; successText?: string },
  ) {
    setBusyKey(key);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(path, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; code?: string };
      if (!res.ok || !json.ok) {
        setError(
          json.code === 'STEP_UP_AUTH_REQUIRED'
            ? 'For security, please sign in again with Google before issuing a refund.'
            : cleanErrorMessage(json.error ?? 'Operation failed.'),
        );
        return false;
      }
      if (options?.closePanel !== false) {
        setPanel('none');
      }
      if (options?.successText) {
        setSuccessMsg(options.successText);
      }
      router.refresh();
      return true;
    } catch {
      setError('Network error. Please retry.');
      return false;
    } finally {
      setBusyKey(null);
    }
  }

  function handleConfirmPayment(e: React.FormEvent) {
    e.preventDefault();
    void callApi(
      'confirm',
      '/api/admin/orders/confirm-payment',
      {
        order_id: props.orderId,
        utr_reference: utr.trim(),
        payment_channel: 'MANUAL_UPI',
      },
      { successText: 'Payment confirmed and statutory invoice issued.' },
    );
  }

  function handleCancelUnpaid() {
    const upiDueLabel = formatInrFromPaise(props.amountDuePaise ?? props.grandTotalPaise);
    const confirmMsg = hasCustomerPaymentConfirmation
      ? `WARNING: The customer already clicked "I Have Paid" on ${props.orderNumber} (${upiDueLabel}). Verify your UPI app has NOT received this payment before cancelling. Cancel anyway and release stock?`
      : `Cancel unpaid order ${props.orderNumber} and release reserved stock?`;
    if (!window.confirm(confirmMsg)) {
      return;
    }
    void callApi(
      'cancel',
      '/api/admin/orders/cancel-unpaid',
      {
        order_id: props.orderId,
        reason: 'Cancelled by admin (payment not received)',
      },
      { successText: 'Order cancelled and reserved stock released.' },
    );
  }

  async function handleRecordHarvest(e: React.FormEvent, item: PendingMtoItem) {
    e.preventDefault();
    const draft = mtoDrafts[item.id] ?? {
      batchCode: item.suggestedBatchCode,
      harvestDate: item.defaultHarvestDate,
      expiryDate: item.defaultExpiryDate,
      delayApproved: false,
    };

    const ok = await callApi(
      `mto-${item.id}`,
      '/api/admin/orders/mto-harvest',
      {
        order_id: props.orderId,
        order_item_id: item.id,
        batch_code: draft.batchCode.trim(),
        harvest_date: draft.harvestDate,
        expiry_date: draft.expiryDate,
        customer_delay_approved: draft.delayApproved,
      },
      {
        closePanel: false,
        successText: `Recorded harvest batch ${draft.batchCode.trim().toUpperCase()} for ${item.productTitle}.`,
      },
    );

    if (ok && props.pendingMtoItems.length <= 1) {
      // Automatically open Ship Manually once the last pending MTO batch is recorded
      setPanel('ship');
    }
  }

  function handleDispatch(e: React.FormEvent) {
    e.preventDefault();
    const costPaise = Math.max(0, Math.round((Number(shipCostRupees) || 0) * 100));
    const isLocal = dispatchType === 'LOCAL_RIDER';
    const partnerName = isLocal ? riderName.trim() || 'Local Farm Rider' : courier.trim();
    const effectiveTrackUrl =
      !isLocal && !trackUrl.trim() && awb.trim()
        ? suggestTrackingUrl(partnerName, awb.trim())
        : trackUrl.trim();

    const chosenVo = selectedDispatchVoId
      ? vendorOrders.find((vo) => vo.id === selectedDispatchVoId)
      : null;

    void callApi(
      'dispatch',
      '/api/admin/orders/dispatch',
      {
        order_id: props.orderId,
        ...(selectedDispatchVoId ? { vendor_order_id: selectedDispatchVoId } : {}),
        dispatch_type: dispatchType,
        courier_name: partnerName,
        awb_code: isLocal ? '' : awb.trim(),
        rider_phone: isLocal ? riderPhone.trim() : '',
        delivery_note: isLocal ? deliveryNote.trim() : '',
        tracking_url: isLocal ? '' : effectiveTrackUrl,
        shipping_cost_paise: costPaise,
      },
      {
        successText: isLocal
          ? `Assigned ${chosenVo ? chosenVo.subOrderNumber : props.orderNumber} to ${partnerName}${riderPhone.trim() ? ` (${riderPhone.trim()})` : ''} and marked out for delivery.`
          : `Dispatched ${chosenVo ? chosenVo.subOrderNumber : props.orderNumber} via ${partnerName} (AWB: ${awb.trim()}).`,
      },
    );
  }

  function handleMarkDelivered(vendorOrderId?: string) {
    const targetVo = vendorOrderId
      ? vendorOrders.find((vo) => vo.id === vendorOrderId)
      : null;
    const label = targetVo
      ? `${targetVo.subOrderNumber} (${targetVo.vendorName})`
      : isMultiVendor
        ? `all ${shippedVendorOrders.length} shipped sub-orders on ${props.orderNumber}`
        : `order ${props.orderNumber}`;
    if (!window.confirm(`Mark ${label} as DELIVERED?`)) return;
    void callApi(
      'deliver',
      '/api/admin/orders/deliver',
      {
        order_id: props.orderId,
        ...(vendorOrderId ? { vendor_order_id: vendorOrderId } : {}),
      },
      {
        successText: targetVo
          ? `Marked ${targetVo.subOrderNumber} as delivered.`
          : 'Order marked as delivered.',
      },
    );
  }

  function handleRefundSubmit(e: React.FormEvent) {
    e.preventDefault();
    const paise = Math.round(Number(refundRupees) * 100);
    if (!Number.isInteger(paise) || paise <= 0 || paise > remainingRefundable) {
      setError('Enter a valid refund amount up to the refundable balance.');
      return;
    }
    void callApi(
      'refund',
      '/api/admin/refunds',
      {
        idempotency_key: `refund-${props.orderId}-${crypto.randomUUID().slice(0, 12)}`,
        order_id: props.orderId,
        requested_refund_paise: paise,
        reason: refundReason.trim(),
      },
      { successText: `Refund of ${formatInrFromPaise(paise)} initiated.` },
    );
  }

  function updateMtoDraft(itemId: string, patch: Partial<MtoDraft>) {
    setMtoDrafts((prev) => {
      const current = prev[itemId];
      if (!current) return prev;
      return { ...prev, [itemId]: { ...current, ...patch } };
    });
  }

  // Context-aware 1-click WhatsApp update message for the customer
  const isCancelledOrder = props.fulfillmentStatus === 'CANCELLED';
  const isExpiredOrFailed =
    props.paymentStatus === 'EXPIRED' || props.paymentStatus === 'FAILED';
  const isRefundedOrder = props.paymentStatus === 'REFUNDED';

  const upiAmountToMatchPaise = props.amountDuePaise ?? props.grandTotalPaise;
  const walletAppliedPaise = props.walletUsedPaise ?? 0;

  const hasCustomerPaymentConfirmation = Boolean(
    props.manualPaymentMarkedPaid || props.submittedUtr,
  );
  // Show amber verification alert for active PENDING orders AND for cron-expired orders where the
  // customer had clicked "I Have Paid" / submitted UTR (skip pulsing banner if staff already
  // intentionally cancelled the order after checking their UPI app).
  const hasUnverifiedUtr = Boolean(
    hasCustomerPaymentConfirmation &&
      ((props.paymentStatus === 'PENDING' && props.fulfillmentStatus !== 'CANCELLED') ||
        (props.paymentStatus === 'EXPIRED' && !props.cancelledByAdmin)),
  );
  const isAwaitingUtr =
    props.paymentStatus === 'PENDING' &&
    !hasCustomerPaymentConfirmation &&
    props.fulfillmentStatus !== 'CANCELLED';

  const whatsAppText = (() => {
    if (isCancelledOrder || isExpiredOrFailed) {
      return `Hi ${props.customerName}, your First Rain Farms order ${props.orderNumber} was cancelled because payment was not completed. No payment is required for this order — if you still need these items, you can place a fresh order anytime on FirstRainFarms.com!`;
    }
    if (isRefundedOrder) {
      return `Hi ${props.customerName}, your First Rain Farms order ${props.orderNumber} has been refunded. Please reply if you need any help with your refund.`;
    }
    if (props.paymentStatus === 'PENDING') {
      if (hasCustomerPaymentConfirmation) {
        return `Hi ${props.customerName}, we saw you marked your First Rain Farms order ${props.orderNumber} (${formatInrFromPaise(upiAmountToMatchPaise)}) as paid — our team is verifying your UPI transfer and will confirm shortly!`;
      }
      return `Hi ${props.customerName}, thank you for your First Rain Farms order ${props.orderNumber} (${formatInrFromPaise(upiAmountToMatchPaise)}). Once you complete your UPI transfer, tap "I Have Paid" on your order page so we can verify and pack your fresh village order right away!`;
    }
    if (props.fulfillmentStatus === 'SHIPPED' || props.fulfillmentStatus === 'PARTIALLY_SHIPPED') {
      const isPartial = props.fulfillmentStatus === 'PARTIALLY_SHIPPED';
      const isLocalShipment =
        props.shipmentProvider === 'LOCAL_RIDER' || props.awbCode?.startsWith('LOCAL-');
      if (isLocalShipment) {
        return isPartial
          ? `Hi ${props.customerName}, part of your First Rain Farms order ${props.orderNumber} is out for delivery with ${props.courierName ?? 'our local farm rider'}! Remaining items from other village partners will follow shortly.`
          : `Hi ${props.customerName}, your First Rain Farms order ${props.orderNumber} is out for delivery with ${props.courierName ?? 'our local farm rider'}! Reply anytime if you need help.`;
      }
      return isPartial
        ? `Hi ${props.customerName}, part of your First Rain Farms order ${props.orderNumber} has shipped via ${props.courierName ?? 'our courier'}! Tracking AWB: ${props.awbCode ?? 'N/A'}${props.trackingUrl ? ` · Track here: ${props.trackingUrl}` : ''}. Remaining items will ship in their own fresh parcel.`
        : `Hi ${props.customerName}, your First Rain Farms order ${props.orderNumber} has been dispatched via ${props.courierName ?? 'our courier'}! Tracking AWB: ${props.awbCode ?? 'N/A'}${props.trackingUrl ? ` · Track here: ${props.trackingUrl}` : ''}.`;
    }
    if (props.fulfillmentStatus === 'DELIVERED') {
      return `Hi ${props.customerName}, your First Rain Farms order ${props.orderNumber} has been delivered! Hope your family loves the fresh village harvest. Reply anytime if you need help.`;
    }
    return `Hi ${props.customerName}, payment is confirmed for your First Rain Farms order ${props.orderNumber}${props.invoiceNumber ? ` (Invoice ${props.invoiceNumber})` : ''}! We are carefully packing your order now and will share tracking once dispatched.`;
  })();

  const whatsAppHref = buildWhatsAppLink(props.customerPhoneE164, whatsAppText);

  const subtitle = props.razorpayPaymentId
    ? `Verified Payment Reference: ${props.razorpayPaymentId}`
    : hasUnverifiedUtr
      ? props.submittedUtr
        ? 'Verify the customer UPI reference above in your UPI app before confirming payment.'
        : 'Customer clicked "I Have Paid" — verify the matching amount in your UPI app before confirming.'
      : 'Confirm payment, record harvest batches, add courier tracking, or message the customer on WhatsApp.';

  return (
    <div className="space-y-4">
      {/* High-Visibility UPI Payment Verification Alert Banner */}
      {hasUnverifiedUtr && (
        <div
          role="alert"
          className="relative overflow-hidden rounded-xl border-2 border-amber-500 border-l-[6px] bg-gradient-to-r from-amber-50 via-amber-50/95 to-orange-50/85 p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white shadow-2xs">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-200 opacity-85" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
                  </span>
                  {props.paymentStatus === 'EXPIRED'
                    ? 'Late Payment · Verify UPI App'
                    : 'Action Required · Verify UPI Payment'}
                </span>
                {props.submittedUtrAtLabel && (
                  <span className="text-[11px] font-semibold text-amber-900/75">
                    Marked paid {props.submittedUtrAtLabel}
                  </span>
                )}
              </div>

              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <p className="text-sm font-bold leading-snug text-amber-950 sm:text-[15px]">
                  {props.submittedUtr
                    ? 'Customer shared UPI payment reference — verify in your UPI app before confirming.'
                    : 'Customer clicked "I Have Paid" — check your UPI app for this amount before confirming.'}
                </p>
              </div>

              <div className="flex flex-wrap items-stretch gap-2.5 pt-0.5">
                {props.submittedUtr && (
                  <div className="inline-flex items-center gap-3 rounded-lg border-2 border-amber-400 bg-white px-3.5 py-2 shadow-2xs">
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-800">
                        UPI Reference / UTR
                      </span>
                      <code className="select-all font-mono text-base font-extrabold tracking-wider text-amber-950 sm:text-lg">
                        {props.submittedUtr}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyUtr}
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-bold text-amber-950 transition-colors hover:bg-amber-100"
                      title="Copy UTR to clipboard"
                    >
                      {copiedUtr ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                )}

                <div className="inline-flex flex-col justify-center rounded-lg border border-amber-300/90 bg-white/85 px-3.5 py-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                    UPI Amount to Match
                  </span>
                  <span className="font-mono text-base font-extrabold tabular-nums text-frf-forest sm:text-lg">
                    {formatInrFromPaise(upiAmountToMatchPaise)}
                  </span>
                  {walletAppliedPaise > 0 && (
                    <span className="text-[10px] font-medium text-amber-900/75">
                      {formatInrFromPaise(walletAppliedPaise)} wallet applied (Total{' '}
                      {formatInrFromPaise(props.grandTotalPaise)})
                    </span>
                  )}
                </div>
              </div>
            </div>

            {props.canVerifyPayment && (
              <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-end">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setUtr(props.submittedUtr ?? '');
                    setPanel('confirm');
                  }}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-frf-forest px-4 text-xs font-bold text-frf-cream shadow-xs transition-colors hover:bg-frf-terracotta sm:text-sm"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {props.paymentStatus === 'EXPIRED'
                    ? 'Verify & Recover Payment'
                    : 'Verify & Confirm Paid'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtle status strip when payment is pending and customer hasn't clicked "I Have Paid" yet */}
      {isAwaitingUtr && (
        <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs text-stone-700">
          <Clock className="h-4 w-4 shrink-0 text-stone-500" />
          <span>
            <strong className="font-semibold text-stone-900">Awaiting customer UPI payment.</strong>{' '}
            Customer has not tapped &ldquo;I Have Paid&rdquo; on the order page yet.
          </span>
        </div>
      )}

      <section className="rounded-xl border border-frf-forest/15 bg-white p-4 shadow-2xs sm:p-5">
      {/* Top Header Row: Title on Left, Action Pills on Right */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-0.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold text-frf-forest">
              Order Operations &amp; Payment Verification
            </p>
            {props.assignedDispatchMode && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  props.assignedDispatchMode === 'SHIPROCKET'
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {props.assignedDispatchMode === 'SHIPROCKET'
                  ? 'Zone: Shiprocket'
                  : 'Zone: Manual (Farmer / Rider)'}
                {props.shippingDistanceKm != null ? ` · ${props.shippingDistanceKm} km` : ''}
              </span>
            )}
          </div>
          <p className="text-frf-forest/70">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          {props.canVerifyPayment &&
            (props.paymentStatus === 'PENDING' || props.paymentStatus === 'EXPIRED') && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setPanel(panel === 'confirm' ? 'none' : 'confirm');
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {props.paymentStatus === 'EXPIRED' ? 'Recover Late Payment' : 'Confirm Paid'}
              </button>
            )}

          {props.canVerifyPayment && props.paymentStatus === 'PENDING' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleCancelUnpaid}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-frf-forest/25 px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta disabled:opacity-50"
            >
              <XCircle className="h-3.5 w-3.5" />
              Cancel Unpaid Order
            </button>
          )}

          {canDispatchNow && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setSelectedDispatchVoId('');
                setPanel(panel === 'ship' ? 'none' : 'ship');
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-frf-terracotta px-3.5 text-xs font-semibold text-white transition-colors hover:bg-frf-forest"
            >
              <Truck className="h-3.5 w-3.5" />
              {props.fulfillmentStatus === 'PARTIALLY_SHIPPED'
                ? 'Ship Remaining Sub-Order'
                : 'Assign Delivery / Ship'}
            </button>
          )}

          {props.canFulfill && hasPendingMto && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setPanel(panel === 'harvest' ? 'none' : 'harvest');
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
            >
              <Sprout className="h-3.5 w-3.5" />
              Record Harvest Batch
            </button>
          )}

          {canMarkDeliveredNow && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (isMultiVendor && shippedVendorOrders.length > 1) {
                  setError(null);
                  setSelectedDeliverVoId('');
                  setPanel(panel === 'deliver' ? 'none' : 'deliver');
                } else {
                  handleMarkDelivered(
                    isMultiVendor && shippedVendorOrders.length === 1
                      ? shippedVendorOrders[0]!.id
                      : undefined,
                  );
                }
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-frf-sage px-3.5 text-xs font-semibold text-white transition-colors hover:bg-frf-forest disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isMultiVendor && shippedVendorOrders.length === 1
                ? `Mark ${shippedVendorOrders[0]!.subOrderNumber.split('-').pop()} Delivered`
                : 'Mark Delivered'}
            </button>
          )}

          {props.invoiceNumber && (
            <a
              href={`/api/admin/orders/${props.orderId}/invoice`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-forest"
            >
              <FileText className="h-3.5 w-3.5" />
              Invoice
            </a>
          )}

          <a
            href={whatsAppHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-frf-sage/40 bg-frf-sage/10 px-3 text-xs font-semibold text-frf-forest transition-colors hover:bg-frf-sage hover:text-white"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            WhatsApp
          </a>

          {props.canRefund && REFUNDABLE.has(props.paymentStatus) && remainingRefundable > 0 && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setPanel(panel === 'refund' ? 'none' : 'refund');
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-frf-terracotta/40 bg-white px-3.5 text-xs font-semibold text-frf-terracotta transition-colors hover:bg-frf-terracotta hover:text-white"
            >
              Refund
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Full-Width Drawer 1: Confirm Payment */}
      {panel === 'confirm' && (
        <form
          onSubmit={handleConfirmPayment}
          className="mt-4 space-y-4 border-t border-frf-forest/10 pt-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-frf-forest">
                Verify UPI Payment for {props.orderNumber}
              </p>
              <p className="text-[11px] text-frf-forest/65">
                Confirming marks this order PAID and automatically generates a GST Tax Invoice.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPanel('none')}
              className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              Close
            </button>
          </div>

            <div className="max-w-md space-y-2">
              {hasUnverifiedUtr && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-950">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span>
                    Match{' '}
                    <strong className="font-mono">
                      {formatInrFromPaise(upiAmountToMatchPaise)}
                    </strong>
                    {props.submittedUtr ? (
                      <>
                        {' '}
                        &amp; UTR <strong className="font-mono">{props.submittedUtr}</strong>
                      </>
                    ) : (
                      ' in your UPI app first, then enter the 12-digit UTR from your UPI receipt below'
                    )}
                    .
                  </span>
                </div>
              )}
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                  UPI UTR / Transaction Reference Number (from your UPI app)
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={60}
                  value={utr}
                  onChange={(e) => setUtr(e.target.value)}
                  placeholder="e.g. 435912345678"
                  className="h-9 w-full rounded-lg border border-frf-forest/20 px-3 font-mono text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                />
              </div>
            </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta disabled:opacity-50"
            >
              {busyKey === 'confirm' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm PAID &amp; Issue GST Invoice
            </button>
            <button
              type="button"
              onClick={() => setPanel('none')}
              className="h-9 rounded-lg border border-stone-200 px-3.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Full-Width Drawer 2: Record Fresh Harvest Batch (Made-to-Order items) */}
      {panel === 'harvest' && hasPendingMto && (
        <div className="mt-4 space-y-4 border-t border-frf-forest/10 pt-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold text-frf-forest">
                <Sprout className="h-4 w-4 text-frf-terracotta" />
                Step 1: Record Fresh Harvest Batch Before Dispatch
              </p>
              <p className="mt-0.5 text-[11px] text-frf-forest/70">
                This order includes freshly picked (made-to-order) items. Save the harvest batch
                below to stamp the harvest date and unlock shipping.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPanel('none')}
              className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              Hide
            </button>
          </div>

          <div className="space-y-3">
            {props.pendingMtoItems.map((item) => {
              const draft = mtoDrafts[item.id] ?? {
                batchCode: item.suggestedBatchCode,
                harvestDate: item.defaultHarvestDate,
                expiryDate: item.defaultExpiryDate,
                delayApproved: false,
              };
              const isSavingThis = busyKey === `mto-${item.id}`;

              return (
                <form
                  key={item.id}
                  onSubmit={(e) => handleRecordHarvest(e, item)}
                  className="rounded-xl border border-frf-terracotta/25 bg-frf-cream/45 p-4"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs">
                      <span className="font-bold text-frf-forest">{item.productTitle}</span>
                      <span className="text-frf-forest/70">
                        {' '}
                        · {item.variantLabel} · Qty <strong>{item.quantity}</strong>
                      </span>
                    </div>
                    <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-frf-forest/75">
                      Max shelf life: {item.shelfLifeDays}d
                      {item.dispatchBy ? ` · Target dispatch: ${item.dispatchBy}` : ''}
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="lg:col-span-2">
                      <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                        Harvest Batch Code
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={60}
                        value={draft.batchCode}
                        onChange={(e) =>
                          updateMtoDraft(item.id, { batchCode: e.target.value.toUpperCase() })
                        }
                        className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 font-mono text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                        Harvest Date
                      </label>
                      <input
                        type="date"
                        required
                        value={draft.harvestDate}
                        onChange={(e) => {
                          const nextHarvest = e.target.value;
                          updateMtoDraft(item.id, {
                            harvestDate: nextHarvest,
                            ...(/^\d{4}-\d{2}-\d{2}$/.test(nextHarvest)
                              ? { expiryDate: addDaysIso(nextHarvest, item.shelfLifeDays) }
                              : {}),
                          });
                        }}
                        className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5 text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                        Best-Before Date
                      </label>
                      <input
                        type="date"
                        required
                        value={draft.expiryDate}
                        onChange={(e) => updateMtoDraft(item.id, { expiryDate: e.target.value })}
                        className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5 text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                      />
                    </div>
                  </div>

                  {item.isPastDispatchBy && (
                    <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-amber-900">
                      <input
                        type="checkbox"
                        required
                        checked={draft.delayApproved}
                        onChange={(e) =>
                          updateMtoDraft(item.id, { delayApproved: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-amber-400 text-frf-forest"
                      />
                      <span>
                        Promised dispatch date ({item.dispatchBy}) has passed — customer approved
                        the updated harvest date.
                      </span>
                    </label>
                  )}

                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:opacity-50"
                    >
                      {isSavingThis ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sprout className="h-3.5 w-3.5" />
                      )}
                      {isSavingThis ? 'Recording…' : 'Save Harvest Batch'}
                    </button>
                  </div>
                </form>
              );
            })}
          </div>
        </div>
      )}

      {/* Full-Width Drawer 3: Assign Delivery / Ship */}
      {panel === 'ship' && (
        <form
          onSubmit={handleDispatch}
          className="mt-4 space-y-4 border-t border-frf-forest/10 pt-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-frf-forest">
                Assign Delivery for {props.orderNumber}
              </p>
              <p className="text-[11px] text-frf-forest/65">
                Assign to a local farmer/rider (no AWB needed) or enter courier tracking details.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPanel('none')}
              className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              Close
            </button>
          </div>

          {/* Multi-Vendor Shipment Scope Selector */}
          {isMultiVendor && (
            <div className="rounded-xl border border-frf-forest/15 bg-frf-cream/45 p-3">
              <label
                htmlFor={`dispatch-scope-${props.orderId}`}
                className="mb-1 block text-[11px] font-bold text-frf-forest"
              >
                Shipment Scope ({vendorOrders.length} Village Producers)
              </label>
              <select
                id={`dispatch-scope-${props.orderId}`}
                value={selectedDispatchVoId}
                onChange={(e) => setSelectedDispatchVoId(e.target.value)}
                className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-medium text-frf-forest focus:border-frf-forest focus:outline-none"
              >
                <option value="">
                  All Remaining Unshipped Sub-Orders ({unshippedVendorOrders.length}) — Hub
                  Consolidated (1 Box)
                </option>
                {vendorOrders.map((vo) => {
                  const closed = DISPATCHED_OR_CLOSED.has(vo.fulfillmentStatus);
                  return (
                    <option key={vo.id} value={vo.id} disabled={closed}>
                      {vo.subOrderNumber} · {vo.vendorName} ({vo.itemCount}{' '}
                      {vo.itemCount === 1 ? 'item' : 'items'}) — {vo.fulfillmentStatus}
                    </option>
                  );
                })}
              </select>
              <p className="mt-1 text-[11px] text-frf-forest/65">
                Pick <strong>Hub Consolidated</strong> when packing all producers into one box, or
                select an individual producer to enter separate courier AWBs.
              </p>
            </div>
          )}

          {/* Mode Toggle: Farmer / Local Rider vs Courier / Shiprocket */}
          <div className="inline-flex flex-wrap rounded-xl border border-frf-forest/15 bg-frf-cream/55 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setDispatchType('LOCAL_RIDER')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition-colors ${
                dispatchType === 'LOCAL_RIDER'
                  ? 'bg-frf-forest text-frf-cream shadow-2xs'
                  : 'text-frf-forest/75 hover:text-frf-forest'
              }`}
            >
              <Sprout className="h-3.5 w-3.5" />
              Farmer / Local Rider (No AWB)
            </button>
            <button
              type="button"
              onClick={() => setDispatchType('COURIER')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition-colors ${
                dispatchType === 'COURIER'
                  ? 'bg-frf-terracotta text-white shadow-2xs'
                  : 'text-frf-forest/75 hover:text-frf-forest'
              }`}
            >
              <Truck className="h-3.5 w-3.5" />
              Courier / Shiprocket (AWB)
            </button>
          </div>

          {(() => {
            const unshippedVoIds = new Set(unshippedVendorOrders.map((vo) => vo.id));
            const scopedPendingMto = selectedDispatchVoId
              ? props.pendingMtoItems.filter(
                  (item) => !item.vendorOrderId || item.vendorOrderId === selectedDispatchVoId,
                )
              : vendorOrders.length > 0
                ? props.pendingMtoItems.filter(
                    (item) => !item.vendorOrderId || unshippedVoIds.has(item.vendorOrderId),
                  )
                : props.pendingMtoItems;
            if (!isPaid || scopedPendingMto.length === 0) return null;
            return (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-frf-forest/15 bg-frf-cream/45 px-3.5 py-2.5 text-xs text-frf-forest/85">
                <span>
                  Freshly picked items in this shipment without a custom batch will automatically be
                  stamped with today&apos;s harvest batch (
                  <code className="font-mono font-semibold text-frf-forest">
                    {scopedPendingMto[0]?.suggestedBatchCode}
                  </code>
                  ) on dispatch.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setPanel('harvest');
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta"
                >
                  <Sprout className="h-3.5 w-3.5" />
                  Customize Date
                </button>
              </div>
            );
          })()}

          {dispatchType === 'LOCAL_RIDER' ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                  Farmer / Rider Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={riderName}
                  onChange={(e) => setRiderName(e.target.value)}
                  placeholder="e.g. Suresh (Village Rider)"
                  className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                  Rider Phone (Optional)
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={riderPhone}
                  onChange={(e) => setRiderPhone(e.target.value)}
                  placeholder="e.g. 9876543210"
                  className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 font-mono text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                  Delivery Slot / Note (Optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={deliveryNote}
                  onChange={(e) => setDeliveryNote(e.target.value)}
                  placeholder="e.g. Evening 5–7 PM handoff"
                  className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                  Rider Payout / Fuel Cost (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={shipCostRupees}
                  onChange={(e) => setShipCostRupees(e.target.value)}
                  placeholder="0"
                  className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 font-mono text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {COURIER_PRESETS.slice(0, 5).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setCourier(preset);
                      if (awb.trim()) {
                        const suggested = suggestTrackingUrl(preset, awb);
                        if (suggested) setTrackUrl(suggested);
                      }
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      courier === preset
                        ? 'border-frf-forest bg-frf-forest text-frf-cream'
                        : 'border-frf-forest/15 bg-frf-ivory text-frf-forest hover:border-frf-terracotta'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                    Courier Partner *
                  </label>
                  <input
                    type="text"
                    list={`couriers-${props.orderId}`}
                    required
                    value={courier}
                    onChange={(e) => setCourier(e.target.value)}
                    placeholder="e.g. Shiprocket, DTDC"
                    className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                  />
                  <datalist id={`couriers-${props.orderId}`}>
                    {COURIER_PRESETS.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                    Tracking / AWB Number *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={awb}
                    onChange={(e) => {
                      const nextAwb = e.target.value;
                      setAwb(nextAwb);
                      if (!trackUrl.trim() && nextAwb.trim().length >= 5) {
                        const suggested = suggestTrackingUrl(courier, nextAwb);
                        if (suggested) setTrackUrl(suggested);
                      }
                    }}
                    placeholder="e.g. AWB123456789"
                    className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 font-mono text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                    Tracking URL (Auto-filled if known)
                  </label>
                  <input
                    type="url"
                    value={trackUrl}
                    onChange={(e) => setTrackUrl(e.target.value)}
                    placeholder="https://..."
                    className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                    Actual Courier Cost (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={shipCostRupees}
                    onChange={(e) => setShipCostRupees(e.target.value)}
                    placeholder="0"
                    className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 font-mono text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-terracotta px-4 text-xs font-semibold text-white transition-colors hover:bg-frf-forest disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyKey === 'dispatch' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : dispatchType === 'LOCAL_RIDER' ? (
                <Sprout className="h-3.5 w-3.5" />
              ) : (
                <Truck className="h-3.5 w-3.5" />
              )}
              {busyKey === 'dispatch'
                ? 'Saving…'
                : dispatchType === 'LOCAL_RIDER'
                  ? 'Assign Local Rider & Mark Out for Delivery'
                  : 'Save Tracking & Mark Shipped'}
            </button>
            <button
              type="button"
              onClick={() => setPanel('none')}
              className="h-9 rounded-lg border border-stone-200 px-3.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Full-Width Drawer 3b: Multi-Vendor Mark Delivered */}
      {panel === 'deliver' && isMultiVendor && shippedVendorOrders.length > 0 && (
        <div className="mt-4 space-y-4 border-t border-frf-forest/10 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-frf-forest">
                Mark Delivered for {props.orderNumber}
              </p>
              <p className="text-[11px] text-frf-forest/65">
                Confirm delivery for all shipped sub-orders, or select one producer&apos;s parcel.
                Unshipped sub-orders cannot be marked delivered until dispatched.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPanel('none')}
              className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              Close
            </button>
          </div>

          <div className="max-w-lg">
            <label
              htmlFor={`deliver-scope-${props.orderId}`}
              className="mb-1 block text-[11px] font-semibold text-frf-forest/80"
            >
              Delivery Scope
            </label>
            <select
              id={`deliver-scope-${props.orderId}`}
              value={selectedDeliverVoId}
              onChange={(e) => setSelectedDeliverVoId(e.target.value)}
              className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-medium text-frf-forest focus:border-frf-forest focus:outline-none"
            >
              <option value="">
                All Shipped Sub-Orders ({shippedVendorOrders.length})
              </option>
              {vendorOrders.map((vo) => {
                const canDeliver = vo.fulfillmentStatus === 'SHIPPED';
                return (
                  <option key={vo.id} value={vo.id} disabled={!canDeliver}>
                    {vo.subOrderNumber} · {vo.vendorName} — {vo.fulfillmentStatus}
                    {!canDeliver && vo.fulfillmentStatus !== 'DELIVERED' ? ' (Ship first)' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleMarkDelivered(selectedDeliverVoId || undefined)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-sage px-4 text-xs font-semibold text-white transition-colors hover:bg-frf-forest disabled:opacity-50"
            >
              {busyKey === 'deliver' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {selectedDeliverVoId
                ? 'Mark Selected Sub-Order Delivered'
                : 'Mark All Shipped Delivered'}
            </button>
            <button
              type="button"
              onClick={() => setPanel('none')}
              className="h-9 rounded-lg border border-stone-200 px-3.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Full-Width Drawer 4: Issue Refund */}
      {panel === 'refund' &&
        props.canRefund &&
        REFUNDABLE.has(props.paymentStatus) &&
        remainingRefundable > 0 && (
          <form
            onSubmit={handleRefundSubmit}
            className="mt-4 space-y-4 border-t border-frf-forest/10 pt-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-frf-forest">
                  Issue Refund for {props.orderNumber}
                </p>
                <p className="text-[11px] text-frf-forest/65">
                  Max refundable balance: <strong>{formatInrFromPaise(remainingRefundable)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPanel('none')}
                className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-50"
              >
                Close
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                  Refund Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={(remainingRefundable / 100).toFixed(2)}
                  value={refundRupees}
                  onChange={(e) => setRefundRupees(e.target.value)}
                  className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 font-mono text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-frf-forest/80">
                  Reason for Refund
                </label>
                <input
                  type="text"
                  minLength={4}
                  maxLength={200}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="e.g. Damaged produce claim within 24 hours"
                  className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 text-xs text-frf-forest focus:border-frf-forest focus:outline-none"
                  required
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta disabled:opacity-50"
              >
                {busyKey === 'refund' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {busyKey === 'refund' ? 'Processing…' : 'Confirm Refund'}
              </button>
              <button
                type="button"
                onClick={() => setPanel('none')}
                className="h-9 rounded-lg border border-stone-200 px-3.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
