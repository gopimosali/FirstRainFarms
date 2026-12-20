export const SYNTHETIC_PHONE_EMAIL_DOMAIN = 'phone.firstrainfarms.internal';

export function isSyntheticPhoneEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const trimmed = email.trim().toLowerCase();
  return trimmed.endsWith(`@${SYNTHETIC_PHONE_EMAIL_DOMAIN}`) || trimmed.endsWith('.internal');
}

/**
 * Guards Resend transactional email sends so Better Auth phone-only
 * placeholder emails never bounce and damage sender reputation.
 */
export function isDeliverableEmail(
  email: string | null | undefined,
  emailIsSynthetic = false,
): email is string {
  if (!email || emailIsSynthetic) return false;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed.includes('@')) return false;
  if (trimmed.endsWith('.internal') || trimmed.endsWith(`@${SYNTHETIC_PHONE_EMAIL_DOMAIN}`)) {
    return false;
  }
  return true;
}

/**
 * Strict Indian mobile E.164 normalization (+91[6-9]XXXXXXXXX) for OTP dispatch.
 * Rejects non-+91 numbers to eliminate international SMS-toll pumping fraud (S3).
 */
export function normalizeIndianPhoneE164(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  throw new Error('INVALID_INDIAN_MOBILE_NUMBER');
}

/**
 * International E.164 normalization strictly for export shipping addresses (NOT OTP login).
 */
export function normalizeShippingPhoneE164(raw: string, countryCode: string): string {
  if (countryCode.toUpperCase() === 'IN') {
    return normalizeIndianPhoneE164(raw);
  }
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  throw new Error('INVALID_SHIPPING_PHONE_NUMBER');
}

export function buildSyntheticPhoneEmail(phoneE164: string): string {
  const digits = phoneE164.replace(/[^\d]/g, '');
  return `${digits}@${SYNTHETIC_PHONE_EMAIL_DOMAIN}`;
}
