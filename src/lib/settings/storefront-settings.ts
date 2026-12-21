import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import {
  DEFAULT_PAYMENT_SUPPORT_SETTINGS,
  PAYMENT_SUPPORT_SETTINGS_KEY,
  paymentSupportSettingsSchema,
  type PaymentSupportSettings,
} from './payment-links';

export {
  buildUpiDeepLink,
  buildWhatsAppLink,
  DEFAULT_PAYMENT_SUPPORT_SETTINGS,
  PAYMENT_SUPPORT_SETTINGS_KEY,
  paymentSupportSettingsSchema,
  type PaymentSupportSettings,
} from './payment-links';

export async function getPaymentSupportSettings(): Promise<PaymentSupportSettings> {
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
