import { eq } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';
import { getDb, schema } from '@/lib/db';
import {
  DEFAULT_DOMESTIC_SHIPPING_RULES,
  DOMESTIC_SHIPPING_RULES_KEY,
  domesticShippingRulesSchema,
  type DomesticShippingRules,
} from '@/lib/shipping/domestic-rates';
import {
  ANNOUNCEMENT_BAR_SETTINGS_KEY,
  announcementBarSettingsSchema,
  DEFAULT_ANNOUNCEMENT_BAR_SETTINGS,
  DEFAULT_ORDER_NOTIFICATION_SETTINGS,
  DEFAULT_PAYMENT_SUPPORT_SETTINGS,
  DEFAULT_PLATFORM_COMPLIANCE_SETTINGS,
  ORDER_NOTIFICATION_SETTINGS_KEY,
  orderNotificationSettingsSchema,
  PAYMENT_SUPPORT_SETTINGS_KEY,
  paymentSupportSettingsSchema,
  PLATFORM_COMPLIANCE_SETTINGS_KEY,
  platformComplianceSettingsSchema,
  type AnnouncementBarSettings,
  type OrderNotificationSettings,
  type PaymentSupportSettings,
  type PlatformComplianceSettings,
} from './payment-links';

export {
  ANNOUNCEMENT_BAR_SETTINGS_KEY,
  announcementBarSettingsSchema,
  buildUpiAppLinksFromUri,
  buildUpiDeepLink,
  buildWhatsAppLink,
  canOrderAcceptManualPayment,
  DEFAULT_ANNOUNCEMENT_BAR_SETTINGS,
  DEFAULT_ORDER_NOTIFICATION_SETTINGS,
  DEFAULT_PAYMENT_SUPPORT_SETTINGS,
  DEFAULT_PLATFORM_COMPLIANCE_SETTINGS,
  isPlaceholderUpiId,
  MANUAL_PAYMENT_HOLD_MS,
  MAX_UPI_AMOUNT_PAISE,
  ORDER_NOTIFICATION_SETTINGS_KEY,
  orderNotificationSettingsSchema,
  parseEmailListInput,
  parseRupeesToPaise,
  resolveAvailablePaymentMethods,
  resolveManualPaymentWindow,
  resolveSelectedPaymentMode,
  PAYMENT_SUPPORT_SETTINGS_KEY,
  paymentSupportSettingsSchema,
  PLATFORM_COMPLIANCE_SETTINGS_KEY,
  platformComplianceSettingsSchema,
  UPI_ID_REGEX,
  type AnnouncementBarSettings,
  type CheckoutPaymentMethodChoice,
  type OrderNotificationSettings,
  type PaymentSupportSettings,
  type PlatformComplianceSettings,
  type ResolvedPaymentMethodsAvailability,
} from './payment-links';

export async function getAnnouncementBarSettingsUncached(): Promise<AnnouncementBarSettings> {
  if (!process.env.DATABASE_URL) {
    return DEFAULT_ANNOUNCEMENT_BAR_SETTINGS;
  }
  try {
    const db = getDb();
    const [row] = await db
      .select({ valueJson: schema.storefrontSettings.valueJson })
      .from(schema.storefrontSettings)
      .where(eq(schema.storefrontSettings.key, ANNOUNCEMENT_BAR_SETTINGS_KEY))
      .limit(1);

    if (!row?.valueJson) return DEFAULT_ANNOUNCEMENT_BAR_SETTINGS;
    const parsed = announcementBarSettingsSchema.safeParse({
      ...DEFAULT_ANNOUNCEMENT_BAR_SETTINGS,
      ...row.valueJson,
    });
    return parsed.success ? parsed.data : DEFAULT_ANNOUNCEMENT_BAR_SETTINGS;
  } catch {
    return DEFAULT_ANNOUNCEMENT_BAR_SETTINGS;
  }
}

export const getAnnouncementBarSettings = unstable_cache(
  async () => getAnnouncementBarSettingsUncached(),
  ['storefront-announcement-bar'],
  { tags: ['storefront-settings'], revalidate: 300 },
);

export async function getPaymentSupportSettingsUncached(): Promise<PaymentSupportSettings> {
  if (!process.env.DATABASE_URL) {
    return DEFAULT_PAYMENT_SUPPORT_SETTINGS;
  }
  try {
    const db = getDb();
    const [row] = await db
      .select({ valueJson: schema.storefrontSettings.valueJson })
      .from(schema.storefrontSettings)
      .where(eq(schema.storefrontSettings.key, PAYMENT_SUPPORT_SETTINGS_KEY))
      .limit(1);

    if (!row?.valueJson) return DEFAULT_PAYMENT_SUPPORT_SETTINGS;
    const parsed = paymentSupportSettingsSchema.safeParse({
      ...DEFAULT_PAYMENT_SUPPORT_SETTINGS,
      ...row.valueJson,
    });
    return parsed.success ? parsed.data : DEFAULT_PAYMENT_SUPPORT_SETTINGS;
  } catch {
    return DEFAULT_PAYMENT_SUPPORT_SETTINGS;
  }
}

export const getPaymentSupportSettings = unstable_cache(
  async () => getPaymentSupportSettingsUncached(),
  ['storefront-payment-support'],
  { tags: ['storefront-settings'], revalidate: 300 },
);

export async function getPlatformComplianceSettingsUncached(): Promise<PlatformComplianceSettings> {
  if (!process.env.DATABASE_URL) {
    return DEFAULT_PLATFORM_COMPLIANCE_SETTINGS;
  }
  try {
    const db = getDb();
    const [row] = await db
      .select({ valueJson: schema.storefrontSettings.valueJson })
      .from(schema.storefrontSettings)
      .where(eq(schema.storefrontSettings.key, PLATFORM_COMPLIANCE_SETTINGS_KEY))
      .limit(1);

    if (!row?.valueJson) return DEFAULT_PLATFORM_COMPLIANCE_SETTINGS;
    const parsed = platformComplianceSettingsSchema.safeParse({
      ...DEFAULT_PLATFORM_COMPLIANCE_SETTINGS,
      ...row.valueJson,
    });
    return parsed.success ? parsed.data : DEFAULT_PLATFORM_COMPLIANCE_SETTINGS;
  } catch {
    return DEFAULT_PLATFORM_COMPLIANCE_SETTINGS;
  }
}

export const getPlatformComplianceSettings = unstable_cache(
  async () => getPlatformComplianceSettingsUncached(),
  ['storefront-platform-compliance'],
  { tags: ['storefront-settings'], revalidate: 300 },
);

export async function getDomesticShippingRulesUncached(): Promise<DomesticShippingRules> {
  if (!process.env.DATABASE_URL) {
    return DEFAULT_DOMESTIC_SHIPPING_RULES;
  }
  try {
    const db = getDb();
    const [row] = await db
      .select({ valueJson: schema.storefrontSettings.valueJson })
      .from(schema.storefrontSettings)
      .where(eq(schema.storefrontSettings.key, DOMESTIC_SHIPPING_RULES_KEY))
      .limit(1);

    if (!row?.valueJson) return DEFAULT_DOMESTIC_SHIPPING_RULES;
    const parsed = domesticShippingRulesSchema.safeParse({
      ...DEFAULT_DOMESTIC_SHIPPING_RULES,
      ...row.valueJson,
    });
    return parsed.success ? parsed.data : DEFAULT_DOMESTIC_SHIPPING_RULES;
  } catch {
    return DEFAULT_DOMESTIC_SHIPPING_RULES;
  }
}

export const getDomesticShippingRules = unstable_cache(
  async () => getDomesticShippingRulesUncached(),
  ['storefront-domestic-shipping-rules'],
  { tags: ['storefront-settings'], revalidate: 300 },
);

export async function getOrderNotificationSettingsUncached(): Promise<OrderNotificationSettings> {
  if (!process.env.DATABASE_URL) {
    return DEFAULT_ORDER_NOTIFICATION_SETTINGS;
  }
  try {
    const db = getDb();
    const [row] = await db
      .select({ valueJson: schema.storefrontSettings.valueJson })
      .from(schema.storefrontSettings)
      .where(eq(schema.storefrontSettings.key, ORDER_NOTIFICATION_SETTINGS_KEY))
      .limit(1);

    if (!row?.valueJson) return DEFAULT_ORDER_NOTIFICATION_SETTINGS;
    const parsed = orderNotificationSettingsSchema.safeParse({
      ...DEFAULT_ORDER_NOTIFICATION_SETTINGS,
      ...row.valueJson,
    });
    return parsed.success ? parsed.data : DEFAULT_ORDER_NOTIFICATION_SETTINGS;
  } catch {
    return DEFAULT_ORDER_NOTIFICATION_SETTINGS;
  }
}

export const getOrderNotificationSettings = unstable_cache(
  async () => getOrderNotificationSettingsUncached(),
  ['storefront-order-notifications'],
  { tags: ['storefront-settings'], revalidate: 300 },
);
