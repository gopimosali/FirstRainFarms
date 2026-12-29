import { z } from 'zod';
import { normalizeShippingPhoneE164 } from '@/lib/auth/email-guard';

export const MAX_SAVED_ADDRESSES = 10;

export const ADDRESS_LABEL_PRESETS = ['Home', 'Office', 'Parents', 'Other'] as const;

export interface SavedAddressDto {
  id: string;
  label: string;
  recipient_name: string;
  phone_e164: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export const saveAddressSchema = z.object({
  label: z.string().trim().min(1, 'Address label is required.').max(40).default('Home'),
  recipient_name: z
    .string()
    .trim()
    .min(2, 'Enter recipient full name (at least 2 characters).')
    .max(150),
  phone: z.string().trim().min(8, 'Enter a valid mobile number.').max(24),
  line1: z.string().trim().min(3, 'Enter house / flat and street address.').max(200),
  line2: z.string().trim().max(200).optional().nullable(),
  landmark: z.string().trim().max(150).optional().nullable(),
  city: z.string().trim().min(2, 'Enter city.').max(100),
  state: z.string().trim().min(2, 'Enter state or province.').max(100),
  pincode: z.string().trim().min(3, 'Enter a valid PIN / postal code.').max(10),
  is_default: z.boolean().optional().default(false),
  upsert_matching: z.boolean().optional().default(false),
});

export const updateAddressSchema = z
  .object({
    label: z.string().trim().min(1).max(40).optional(),
    recipient_name: z.string().trim().min(2).max(150).optional(),
    phone: z.string().trim().min(8).max(24).optional(),
    line1: z.string().trim().min(3).max(200).optional(),
    line2: z.string().trim().max(200).optional().nullable(),
    landmark: z.string().trim().max(150).optional().nullable(),
    city: z.string().trim().min(2).max(100).optional(),
    state: z.string().trim().min(2).max(100).optional(),
    pincode: z.string().trim().min(3).max(10).optional(),
    is_default: z.boolean().optional(),
  })
  .refine((val) => Object.keys(val).length > 0, 'Provide at least one field to update.');

export function normalizeAddressPhone(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('INVALID_ADDRESS_PHONE');
  }
  const digits = trimmed.replace(/[^\d]/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (trimmed.startsWith('+') && digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  return normalizeShippingPhoneE164(trimmed, 'INTL');
}

export function isSameAddressFingerprint(
  a: { recipientName: string; line1: string; pincode: string },
  b: { recipientName: string; line1: string; pincode: string },
): boolean {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  return (
    norm(a.recipientName) === norm(b.recipientName) &&
    norm(a.line1) === norm(b.line1) &&
    norm(a.pincode) === norm(b.pincode)
  );
}

export function serializeSavedAddress(row: {
  id: string;
  label: string;
  recipientName: string;
  phoneE164: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}): SavedAddressDto {
  return {
    id: row.id,
    label: row.label,
    recipient_name: row.recipientName,
    phone_e164: row.phoneE164,
    line1: row.line1,
    line2: row.line2,
    landmark: row.landmark,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    is_default: row.isDefault,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}
