export const SYNTHETIC_PHONE_EMAIL_DOMAIN = 'phone.firstrainfarms.internal';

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
 * Normalizes a 10-digit Indian mobile number or E.164 phone string into strict +91XXXXXXXXXX.
 */
export function normalizeIndianPhoneE164(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  if (raw.startsWith('+') && digits.length >= 10 && digits.length <= 15) {
    return `+${digits}`;
  }
  throw new Error('INVALID_PHONE_NUMBER');
}

export function buildSyntheticPhoneEmail(phoneE164: string): string {
  const digits = phoneE164.replace(/[^\d]/g, '');
  return `${digits}@${SYNTHETIC_PHONE_EMAIL_DOMAIN}`;
}
