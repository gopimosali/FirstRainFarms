import { eq } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';
import { getDb, schema } from '@/lib/db';
import {
  ANNOUNCEMENT_BAR_SETTINGS_KEY,
  announcementBarSettingsSchema,
  DEFAULT_ANNOUNCEMENT_BAR_SETTINGS,
  DEFAULT_PAYMENT_SUPPORT_SETTINGS,
  PAYMENT_SUPPORT_SETTINGS_KEY,
  paymentSupportSettingsSchema,
  type AnnouncementBarSettings,
  type PaymentSupportSettings,
} from './payment-links';

export {
  ANNOUNCEMENT_BAR_SETTINGS_KEY,
  announcementBarSettingsSchema,
  buildUpiDeepLink,
  buildWhatsAppLink,
  DEFAULT_ANNOUNCEMENT_BAR_SETTINGS,
  DEFAULT_PAYMENT_SUPPORT_SETTINGS,
  PAYMENT_SUPPORT_SETTINGS_KEY,
  paymentSupportSettingsSchema,
  type AnnouncementBarSettings,
  type PaymentSupportSettings,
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

async function getPaymentSupportSettingsUncached(): Promise<PaymentSupportSettings> {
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
