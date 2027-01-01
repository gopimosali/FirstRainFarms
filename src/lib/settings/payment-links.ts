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
  extra_manager_emails: z
    .array(singleEmailSchema)
    .max(20, 'You can configure up to 20 extra order alert email addresses.')
    .default([]),
});

export type OrderNotificationSettings = z.infer<typeof orderNotificationSettingsSchema>;

export const DEFAULT_ORDER_NOTIFICATION_SETTINGS: OrderNotificationSettings = {
  notify_order_managers: true,
  notify_vendors: true,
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

export const paymentSupportSettingsSchema = z.object({
  enable_razorpay: z.boolean().default(true),
  whatsapp_number: z.string().trim().min(10).max(20),
  support_email: z.string().trim().email(),
});

export type PaymentSupportSettings = z.infer<typeof paymentSupportSettingsSchema>;

export const DEFAULT_PAYMENT_SUPPORT_SETTINGS: PaymentSupportSettings = {
  enable_razorpay: true,
  whatsapp_number: '+919000000000',
  support_email: 'care@firstrainfarms.com',
};

export type CheckoutPaymentMethodChoice = 'RAZORPAY';

export interface ResolvedPaymentMethodsAvailability {
  razorpayConfigured: boolean;
  razorpayEnabled: boolean;
  methods: CheckoutPaymentMethodChoice[];
  defaultMethod: CheckoutPaymentMethodChoice | null;
}

/**
 * Resolves whether online checkout (Razorpay — UPI / Cards / Netbanking) is active
 * based on Admin Store Settings and Razorpay API key configuration.
 */
export function resolveAvailablePaymentMethods(input: {
  settings: Pick<PaymentSupportSettings, 'enable_razorpay'>;
  razorpayConfigured: boolean;
}): ResolvedPaymentMethodsAvailability {
  const razorpayEnabled = Boolean(input.settings.enable_razorpay && input.razorpayConfigured);
  const methods: CheckoutPaymentMethodChoice[] = razorpayEnabled ? ['RAZORPAY'] : [];
  return {
    razorpayConfigured: input.razorpayConfigured,
    razorpayEnabled,
    methods,
    defaultMethod: methods[0] ?? null,
  };
}

/**
 * Validates that Razorpay online checkout is enabled before creating a prepaid order.
 */
export function resolveSelectedPaymentMode(input: {
  availability: ResolvedPaymentMethodsAvailability;
}): CheckoutPaymentMethodChoice {
  if (!input.availability.razorpayEnabled) {
    throw new Error(
      'NO_PAYMENT_METHODS_ENABLED: Online checkout payments are temporarily paused. Please contact support.',
    );
  }
  return 'RAZORPAY';
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
