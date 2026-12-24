import { z } from 'zod';

export const PAYMENT_SUPPORT_SETTINGS_KEY = 'manual_payment_and_support';
export const ANNOUNCEMENT_BAR_SETTINGS_KEY = 'storefront_announcement_bar';
export const PLATFORM_COMPLIANCE_SETTINGS_KEY = 'platform_compliance';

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
  upi_id: z.string().trim().min(3).max(100),
  upi_payee_name: z.string().trim().min(2).max(120),
  bank_account_name: z.string().trim().min(2).max(150),
  bank_account_number: z.string().trim().max(40).default(''),
  bank_ifsc: z.string().trim().max(20).default(''),
  bank_name: z.string().trim().max(100).default(''),
  whatsapp_number: z.string().trim().min(10).max(20),
  support_email: z.string().trim().email(),
  payment_note: z.string().trim().max(250).default('Include your Order Number in the UPI remarks.'),
});

export type PaymentSupportSettings = z.infer<typeof paymentSupportSettingsSchema>;

export const DEFAULT_PAYMENT_SUPPORT_SETTINGS: PaymentSupportSettings = {
  upi_id: 'firstrainfarms@upi',
  upi_payee_name: 'First Rain Farms',
  bank_account_name: 'First Rain Farms',
  bank_account_number: 'Configure in /admin/settings',
  bank_ifsc: 'Configure in /admin/settings',
  bank_name: 'Configure in /admin/settings',
  whatsapp_number: '+919000000000',
  support_email: 'care@firstrainfarms.com',
  payment_note: 'Mention your Order Number (e.g. FRF-2026-000104) in the UPI / bank remark.',
};

export function buildUpiDeepLink(input: {
  upiId: string;
  payeeName: string;
  amountPaise: number;
  orderNumber: string;
}): string {
  const amountRupees = (input.amountPaise / 100).toFixed(2);
  const params = new URLSearchParams({
    pa: input.upiId,
    pn: input.payeeName,
    am: amountRupees,
    cu: 'INR',
    tn: `First Rain Farms ${input.orderNumber}`,
  });
  return `upi://pay?${params.toString()}`;
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
