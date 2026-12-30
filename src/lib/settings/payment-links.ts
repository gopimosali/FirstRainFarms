import { z } from 'zod';

export const PAYMENT_SUPPORT_SETTINGS_KEY = 'manual_payment_and_support';
export const ANNOUNCEMENT_BAR_SETTINGS_KEY = 'storefront_announcement_bar';
export const PLATFORM_COMPLIANCE_SETTINGS_KEY = 'platform_compliance';
export const ORDER_NOTIFICATION_SETTINGS_KEY = 'order_notifications';

const singleEmailSchema = z.string().trim().email();

export function parseEmailListInput(raw: string | string[] | null | undefined): string[] {
  const parts = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\s,;]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of parts) {
    const cleaned = item.trim().toLowerCase();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
  }
  return out;
}

export const orderNotificationSettingsSchema = z.object({
  notify_order_managers: z.boolean().default(true),
  notify_vendors: z.boolean().default(true),
  notify_customer_on_manual_order: z.boolean().default(true),
  extra_manager_emails: z
    .array(singleEmailSchema)
    .max(20, 'You can configure up to 20 extra order alert email addresses.')
    .default([]),
});

export type OrderNotificationSettings = z.infer<typeof orderNotificationSettingsSchema>;

export const DEFAULT_ORDER_NOTIFICATION_SETTINGS: OrderNotificationSettings = {
  notify_order_managers: true,
  notify_vendors: true,
  notify_customer_on_manual_order: true,
  extra_manager_emails: [],
};

export const platformComplianceSettingsSchema = z.object({
  legal_name: z.string().trim().min(2, 'Business name is required').max(150).default('First Rain Farms'),
  fssai_license_no: z
    .string()
    .trim()
    .max(30)
    .default('')
    .refine(
      (val) => val === '' || val.length >= 5,
      'Enter a valid FSSAI license number (at least 5 characters), or leave blank for now.',
    ),
  fssai_expires_at: z
    .string()
    .trim()
    .default('')
    .refine(
      (val) => val === '' || /^\d{4}-\d{2}-\d{2}$/.test(val),
      'Enter expiry date in YYYY-MM-DD format, or leave blank.',
    ),
});

export type PlatformComplianceSettings = z.infer<typeof platformComplianceSettingsSchema>;

export const DEFAULT_PLATFORM_COMPLIANCE_SETTINGS: PlatformComplianceSettings = {
  legal_name: 'First Rain Farms',
  fssai_license_no: '',
  fssai_expires_at: '',
};

export const announcementBarSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  text: z.string().trim().min(1, 'Announcement text is required').max(220),
  link_url: z
    .string()
    .trim()
    .max(200)
    .default('')
    .refine(
      (val) => val === '' || val.startsWith('/') || val.startsWith('https://'),
      'Link must be empty, an internal path starting with /, or an https:// URL',
    ),
});

export type AnnouncementBarSettings = z.infer<typeof announcementBarSettingsSchema>;

export const DEFAULT_ANNOUNCEMENT_BAR_SETTINGS: AnnouncementBarSettings = {
  enabled: true,
  text: 'Direct from Indian village farms · Freshly harvested batches · Free India delivery above ₹999',
  link_url: '',
};

export const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.-]{1,31}$/;
export const MAX_UPI_AMOUNT_PAISE = 10_000_000; // ₹1,00,000 standard NPCI UPI per-txn limit

export const paymentSupportSettingsSchema = z.object({
  enable_manual_upi: z.boolean().default(true),
  enable_razorpay: z.boolean().default(true),
  upi_id: z
    .string()
    .trim()
    .min(3, 'Enter a valid UPI ID (e.g. firstrainfarms@okhdfcbank)')
    .max(100, 'UPI ID must be 100 characters or fewer')
    .regex(UPI_ID_REGEX, 'Enter a valid UPI ID (e.g. firstrainfarms@okhdfcbank)'),
  upi_payee_name: z.string().trim().min(2, 'UPI payee name is required').max(120),
  whatsapp_number: z.string().trim().min(10).max(20),
  support_email: z.string().trim().email(),
  payment_note: z.string().trim().max(250).default('Include your Order Number in the UPI remarks.'),
});

export type PaymentSupportSettings = z.infer<typeof paymentSupportSettingsSchema>;

export const DEFAULT_PAYMENT_SUPPORT_SETTINGS: PaymentSupportSettings = {
  enable_manual_upi: true,
  enable_razorpay: true,
  upi_id: 'firstrainfarms@upi',
  upi_payee_name: 'First Rain Farms',
  whatsapp_number: '+919000000000',
  support_email: 'care@firstrainfarms.com',
  payment_note: 'Mention your Order Number (e.g. FRF-2026-000104) in the UPI remark.',
};

export type CheckoutPaymentMethodChoice = 'RAZORPAY' | 'MANUAL_UPI';

export interface ResolvedPaymentMethodsAvailability {
  razorpayConfigured: boolean;
  razorpayEnabled: boolean;
  manualUpiEnabled: boolean;
  methods: CheckoutPaymentMethodChoice[];
  defaultMethod: CheckoutPaymentMethodChoice | null;
}

/**
 * Resolves which prepaid checkout payment methods are live right now based on
 * Admin Store Settings toggles and whether Razorpay API keys are configured.
 * Both methods keep the exact same order price (zero surcharge).
 */
export function resolveAvailablePaymentMethods(input: {
  settings: Pick<PaymentSupportSettings, 'enable_manual_upi' | 'enable_razorpay'>;
  razorpayConfigured: boolean;
}): ResolvedPaymentMethodsAvailability {
  const razorpayEnabled = Boolean(input.settings.enable_razorpay && input.razorpayConfigured);
  const manualUpiEnabled = Boolean(input.settings.enable_manual_upi);
  const methods: CheckoutPaymentMethodChoice[] = [];
  if (razorpayEnabled) methods.push('RAZORPAY');
  if (manualUpiEnabled) methods.push('MANUAL_UPI');
  return {
    razorpayConfigured: input.razorpayConfigured,
    razorpayEnabled,
    manualUpiEnabled,
    methods,
    defaultMethod: methods[0] ?? null,
  };
}

/**
 * Validates and resolves the final payment mode for a checkout request.
 * Never lets a client force a disabled or unconfigured payment method.
 */
export function resolveSelectedPaymentMode(input: {
  requestedMethod?: CheckoutPaymentMethodChoice | null;
  availability: ResolvedPaymentMethodsAvailability;
}): CheckoutPaymentMethodChoice {
  const { requestedMethod, availability } = input;
  if (availability.methods.length === 0) {
    throw new Error(
      'NO_PAYMENT_METHODS_ENABLED: Online checkout payments are temporarily paused. Please contact support.',
    );
  }
  if (!requestedMethod) {
    return availability.defaultMethod!;
  }
  if (requestedMethod === 'RAZORPAY') {
    if (!availability.razorpayEnabled) {
      throw new Error(
        'PAYMENT_METHOD_UNAVAILABLE: Instant online payment (Razorpay) is currently unavailable. Please choose Direct UPI.',
      );
    }
    return 'RAZORPAY';
  }
  if (!availability.manualUpiEnabled) {
    throw new Error(
      'PAYMENT_METHOD_UNAVAILABLE: Direct UPI QR payment is currently unavailable. Please choose Instant Pay.',
    );
  }
  return 'MANUAL_UPI';
}

export function isPlaceholderUpiId(upiId: string): boolean {
  return upiId.trim().toLowerCase() === DEFAULT_PAYMENT_SUPPORT_SETTINGS.upi_id.toLowerCase();
}

/**
 * Parses a rupee string (e.g. "499", "1,250.50", "₹ 299.5") into exact integer paise
 * without floating-point drift. Returns null if empty or invalid.
 */
export function parseRupeesToPaise(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return null;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const rupeesPart = Number.parseInt(match[1]!, 10);
  const paisePart = match[2] ? Number.parseInt(match[2].padEnd(2, '0'), 10) : 0;
  if (!Number.isSafeInteger(rupeesPart)) return null;
  const total = rupeesPart * 100 + paisePart;
  if (!Number.isSafeInteger(total) || total <= 0) return null;
  return total;
}

export function buildUpiDeepLink(input: {
  upiId: string;
  payeeName: string;
  amountPaise?: number | null;
  orderNumber?: string | null;
  note?: string | null;
}): string {
  const pa = input.upiId.trim();
  const pn = input.payeeName.trim();
  const entries: Array<[string, string]> = [
    ['pa', pa],
    ['pn', pn],
  ];

  if (
    typeof input.amountPaise === 'number' &&
    Number.isFinite(input.amountPaise) &&
    Math.round(input.amountPaise) > 0
  ) {
    const amountRupees = (Math.round(input.amountPaise) / 100).toFixed(2);
    entries.push(['am', amountRupees]);
  }

  entries.push(['cu', 'INR']);

  const rawNote =
    input.note?.trim() ||
    (input.orderNumber?.trim() ? `First Rain Farms ${input.orderNumber.trim()}` : '');
  if (rawNote) {
    entries.push(['tn', rawNote.slice(0, 50)]);
  }

  // Use encodeURIComponent (%20 for spaces rather than +) for maximum GPay/PhonePe/iOS compatibility
  const query = entries.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `upi://pay?${query}`;
}

export interface UpiAppDeepLinks {
  gpay: string;
  phonepe: string;
  paytm: string;
  bhim: string;
  upi: string;
}

export type UpiDeepLinkPlatform = 'ios' | 'android';

/**
 * Derives app-specific UPI deep links from a standard `upi://pay?...` URI.
 * - iOS (iPhone Safari): Google Pay requires `gpay://upi/pay?...` (legacy `tez://`
 *   fails with "address is invalid"), and BHIM uses `bhim://pay?...`.
 * - Android: Google Pay uses `tez://upi/pay?...`.
 */
export function buildUpiAppLinksFromUri(
  upiUri: string,
  platform: UpiDeepLinkPlatform = 'ios',
): UpiAppDeepLinks {
  const qIndex = upiUri.indexOf('?');
  const query = qIndex >= 0 ? upiUri.slice(qIndex + 1) : '';
  const suffix = query ? `?${query}` : '';
  return {
    gpay: platform === 'android' ? `tez://upi/pay${suffix}` : `gpay://upi/pay${suffix}`,
    phonepe: `phonepe://pay${suffix}`,
    paytm: `paytmmp://pay${suffix}`,
    bhim: `bhim://pay${suffix}`,
    upi: `upi://pay${suffix}`,
  };
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export const MANUAL_PAYMENT_HOLD_MS = 24 * 60 * 60 * 1000;

/**
 * Single source of truth for whether an order may display UPI QR payment instructions
 * and accept manual UTR submissions. Explicitly blocks CANCELLED, EXPIRED, FAILED,
 * PAID, REFUNDED, and past-reservation-expiry orders.
 */
export function canOrderAcceptManualPayment(order: {
  paymentStatus: string;
  fulfillmentStatus: string;
  paymentMethod: string | null;
  razorpayOrderId?: string | null;
  amountDuePaise: number;
  reservationExpiresAt?: Date | null;
  nowMs?: number;
}): boolean {
  if (order.paymentStatus !== 'PENDING') return false;
  if (order.fulfillmentStatus === 'CANCELLED') return false;
  if (order.razorpayOrderId) return false;
  if (order.amountDuePaise <= 0) return false;
  if (order.paymentMethod !== 'MANUAL_UPI' && order.paymentMethod !== 'MANUAL_BANK') {
    return false;
  }
  if (order.reservationExpiresAt) {
    const now = order.nowMs ?? Date.now();
    if (order.reservationExpiresAt.getTime() <= now) {
      return false;
    }
  }
  return true;
}

export interface ManualPaymentWindowState {
  canPayViaUpi: boolean;
  reservationExpired: boolean;
  reservationExpiresAt: Date | null;
}

/**
 * Evaluates both order payment status and the underlying 24-hour reservation hold
 * so expired unpaid holds never show a live UPI QR even if the expiry cron hasn't run yet.
 */
export function resolveManualPaymentWindow(input: {
  paymentStatus: string;
  fulfillmentStatus: string;
  paymentMethod: string | null;
  razorpayOrderId?: string | null;
  amountDuePaise: number;
  createdAt: Date;
  heldExpiresAtList: Date[];
  hasExpiredHold: boolean;
  nowMs?: number;
}): ManualPaymentWindowState {
  const baseEligible = canOrderAcceptManualPayment({
    paymentStatus: input.paymentStatus,
    fulfillmentStatus: input.fulfillmentStatus,
    paymentMethod: input.paymentMethod,
    razorpayOrderId: input.razorpayOrderId,
    amountDuePaise: input.amountDuePaise,
  });

  if (!baseEligible) {
    return {
      canPayViaUpi: false,
      reservationExpired: false,
      reservationExpiresAt: null,
    };
  }

  const now = input.nowMs ?? Date.now();
  let reservationExpiresAt: Date;
  if (input.heldExpiresAtList.length > 0) {
    const minMs = Math.min(...input.heldExpiresAtList.map((d) => d.getTime()));
    reservationExpiresAt = new Date(minMs);
  } else if (input.hasExpiredHold) {
    return {
      canPayViaUpi: false,
      reservationExpired: true,
      reservationExpiresAt: null,
    };
  } else {
    reservationExpiresAt = new Date(input.createdAt.getTime() + MANUAL_PAYMENT_HOLD_MS);
  }

  const expired = reservationExpiresAt.getTime() <= now;
  return {
    canPayViaUpi: !expired,
    reservationExpired: expired,
    reservationExpiresAt,
  };
}
