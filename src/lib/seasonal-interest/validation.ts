import { z } from 'zod';

export const SEASONAL_INTEREST_SOURCES = ['pdp', 'product_card', 'seasonal_page'] as const;
export type SeasonalInterestSource = (typeof SEASONAL_INTEREST_SOURCES)[number];

export function normalizeInterestEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const seasonalInterestSubmitSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, 'Please enter your full name.')
    .max(120, 'Full name must be 120 characters or fewer.'),
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address.')
    .max(160, 'Email address must be 160 characters or fewer.')
    .transform(normalizeInterestEmail),
  variant_id: z.string().uuid().optional().nullable(),
  source: z.enum(SEASONAL_INTEREST_SOURCES).optional().default('pdp'),
  turnstile_token: z.string().nullable().optional(),
  /** Hidden honeypot field — real visitors leave this blank */
  website: z.string().max(200).optional().or(z.literal('')),
});

export type SeasonalInterestSubmitInput = z.infer<typeof seasonalInterestSubmitSchema>;

export const notifySeasonalInterestSchema = z.object({
  product_id: z.string().uuid('Please choose a valid seasonal product.'),
  mode: z.enum(['send_email', 'mark_notified_only']).optional().default('send_email'),
  custom_note: z
    .string()
    .trim()
    .max(400, 'Custom harvest note must be 400 characters or fewer.')
    .optional()
    .or(z.literal('')),
});

export type NotifySeasonalInterestInput = z.infer<typeof notifySeasonalInterestSchema>;

/**
 * Neutralizes CSV formula injection (Excel/Sheets `=`, `+`, `-`, `@`, tab, CR)
 * and formats the cell according to RFC 4180.
 */
export function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
