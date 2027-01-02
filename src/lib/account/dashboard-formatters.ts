export const CUSTOMER_ORDER_FILTER_VALUES = [
  'all',
  'active',
  'delivered',
  'closed',
] as const;

export type CustomerOrderFilter = (typeof CUSTOMER_ORDER_FILTER_VALUES)[number];

export type AccountBadgeTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

export interface CustomerOrderStatusMeta {
  primaryLabel: string;
  primaryTone: AccountBadgeTone;
  secondaryLabel: string | null;
  secondaryTone: AccountBadgeTone | null;
  filterBucket: Exclude<CustomerOrderFilter, 'all'>;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const COUNTRY_NAMES: Record<string, string> = {
  IN: 'India',
  US: 'United States',
  GB: 'United Kingdom',
  UK: 'United Kingdom',
  AE: 'UAE',
  CA: 'Canada',
  SG: 'Singapore',
  AU: 'Australia',
  DE: 'Germany',
  FR: 'France',
  NL: 'Netherlands',
  NZ: 'New Zealand',
};

const CLAIM_STATUS_LABELS: Record<string, { label: string; tone: AccountBadgeTone }> = {
  REQUESTED: { label: 'Support Requested', tone: 'warning' },
  UNDER_REVIEW: { label: 'Claim Under Review', tone: 'warning' },
  APPROVED_REFUND: { label: 'Refund Approved', tone: 'info' },
  APPROVED_REPLACEMENT: { label: 'Replacement Approved', tone: 'info' },
  REJECTED: { label: 'Claim Closed', tone: 'neutral' },
  CLOSED: { label: 'Claim Resolved', tone: 'neutral' },
};

/**
 * Formats a Date or ISO timestamp deterministically in UTC (e.g. "2 Jan 2027")
 * to prevent server/client hydration mismatches across time zones.
 */
export function formatAccountDate(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return '';
  const day = date.getUTCDate();
  const month = SHORT_MONTHS[date.getUTCMonth()] ?? '';
  const year = date.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

export function formatDestinationCountry(code: string | null | undefined): string {
  const normalized = (code ?? 'IN').trim().toUpperCase();
  return COUNTRY_NAMES[normalized] ?? normalized;
}

export function getUserInitials(name: string | null | undefined): string {
  const cleaned = (name ?? '').trim();
  if (!cleaned) return 'FR';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function formatOrderItemsSummary(
  items: Array<{ title: string; quantity: number }>,
): string | null {
  if (items.length === 0) return null;
  const first = items[0]!;
  if (items.length === 1) {
    return first.quantity > 1 ? `${first.title} × ${first.quantity}` : first.title;
  }
  const extraCount = items.length - 1;
  return `${first.title} + ${extraCount} more ${extraCount === 1 ? 'item' : 'items'}`;
}

/**
 * Maps independent database payment, fulfillment, and return-claim enums into
 * clear, plain-English customer badges without collapsing order state invariants.
 */
export function getCustomerOrderStatusMeta(order: {
  paymentStatus: string;
  fulfillmentStatus: string;
  returnClaimStatus?: string | null;
}): CustomerOrderStatusMeta {
  const payment = order.paymentStatus.toUpperCase();
  const fulfillment = order.fulfillmentStatus.toUpperCase();
  const claim = (order.returnClaimStatus ?? 'NONE').toUpperCase();

  let secondaryLabel: string | null = null;
  let secondaryTone: AccountBadgeTone | null = null;

  if (payment === 'REFUNDED') {
    secondaryLabel = 'Refunded';
    secondaryTone = 'info';
  } else if (payment === 'PARTIALLY_REFUNDED') {
    secondaryLabel = 'Partially Refunded';
    secondaryTone = 'info';
  } else if (payment === 'PAID_REFUND_REQUIRED') {
    secondaryLabel = 'Refund Processing';
    secondaryTone = 'warning';
  } else if (claim !== 'NONE' && CLAIM_STATUS_LABELS[claim]) {
    secondaryLabel = CLAIM_STATUS_LABELS[claim]!.label;
    secondaryTone = CLAIM_STATUS_LABELS[claim]!.tone;
  }

  if (fulfillment === 'CANCELLED') {
    return {
      primaryLabel: 'Cancelled',
      primaryTone: 'danger',
      secondaryLabel,
      secondaryTone,
      filterBucket: 'closed',
    };
  }

  if (payment === 'EXPIRED') {
    return {
      primaryLabel: 'Payment Expired',
      primaryTone: 'neutral',
      secondaryLabel,
      secondaryTone,
      filterBucket: 'closed',
    };
  }

  if (payment === 'FAILED') {
    return {
      primaryLabel: 'Payment Failed',
      primaryTone: 'danger',
      secondaryLabel,
      secondaryTone,
      filterBucket: 'closed',
    };
  }

  if (payment === 'PENDING') {
    return {
      primaryLabel: 'Awaiting Payment',
      primaryTone: 'warning',
      secondaryLabel,
      secondaryTone,
      filterBucket: 'active',
    };
  }

  switch (fulfillment) {
    case 'DELIVERED':
      return {
        primaryLabel: 'Delivered',
        primaryTone: 'success',
        secondaryLabel,
        secondaryTone,
        filterBucket: 'delivered',
      };
    case 'SHIPPED':
      return {
        primaryLabel: 'In Transit',
        primaryTone: 'info',
        secondaryLabel,
        secondaryTone,
        filterBucket: 'active',
      };
    case 'PARTIALLY_SHIPPED':
      return {
        primaryLabel: 'Partially Shipped',
        primaryTone: 'info',
        secondaryLabel,
        secondaryTone,
        filterBucket: 'active',
      };
    case 'READY_TO_SHIP':
      return {
        primaryLabel: 'Ready for Dispatch',
        primaryTone: 'info',
        secondaryLabel,
        secondaryTone,
        filterBucket: 'active',
      };
    case 'PACKING':
      return {
        primaryLabel: 'Freshly Packing',
        primaryTone: 'info',
        secondaryLabel,
        secondaryTone,
        filterBucket: 'active',
      };
    case 'BATCHED_FOR_EXPORT':
      return {
        primaryLabel: 'Scheduled for Weekly Export',
        primaryTone: 'info',
        secondaryLabel,
        secondaryTone,
        filterBucket: 'active',
      };
    case 'RTO':
      return {
        primaryLabel: 'Returned to Hub',
        primaryTone: 'danger',
        secondaryLabel,
        secondaryTone,
        filterBucket: 'closed',
      };
    default:
      return {
        primaryLabel: 'Order Confirmed',
        primaryTone: 'success',
        secondaryLabel,
        secondaryTone,
        filterBucket: 'active',
      };
  }
}
