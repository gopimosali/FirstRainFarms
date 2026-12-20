import { describe, expect, it } from 'vitest';
import {
  buildSyntheticPhoneEmail,
  isDeliverableEmail,
  normalizeIndianPhoneE164,
} from './email-guard';
import { signGuestCookieValue, verifyGuestCookieValue } from './guards';
import { PERMISSIONS, validatePermissions } from './permissions';
import { validateUploadRequest } from '@/lib/storage/r2';

describe('Auth, Phone-Only Email Guard, RBAC & R2 Upload Security', () => {
  it('blocks Resend delivery to Better Auth synthetic phone-only emails', () => {
    const synthetic = buildSyntheticPhoneEmail('+919876543210');
    expect(synthetic).toBe('919876543210@phone.firstrainfarms.internal');
    expect(isDeliverableEmail(synthetic, false)).toBe(false);
    expect(isDeliverableEmail('real@example.com', true)).toBe(false);
    expect(isDeliverableEmail('customer@example.com', false)).toBe(true);
    expect(isDeliverableEmail(null, false)).toBe(false);
  });

  it('normalizes Indian mobile numbers to strict E.164', () => {
    expect(normalizeIndianPhoneE164('98765 43210')).toBe('+919876543210');
    expect(normalizeIndianPhoneE164('+91-9876543210')).toBe('+919876543210');
    expect(() => normalizeIndianPhoneE164('12345')).toThrow('INVALID_INDIAN_MOBILE_NUMBER');
  });

  it('rejects unknown permission keys outside ALL_PERMISSIONS', () => {
    expect(validatePermissions([PERMISSIONS.ORDERS_READ, PERMISSIONS.ORDERS_FULFILL])).toEqual([
      'orders:read',
      'orders:fulfill',
    ]);
    expect(() => validatePermissions(['orders:read', 'super:root'])).toThrow(
      'Invalid permission keys',
    );
  });

  it('signs and verifies HttpOnly guest cookies with tamper rejection', () => {
    const secret = 'test-secret-key-at-least-32-bytes-long';
    const signed = signGuestCookieValue('order-uuid-123', secret);
    expect(verifyGuestCookieValue(signed, secret)).toBe('order-uuid-123');
    expect(verifyGuestCookieValue(`${signed}tamper`, secret)).toBeNull();
    expect(verifyGuestCookieValue(signed, 'wrong-secret')).toBeNull();
  });

  it('blocks SVG uploads and oversized files on Cloudflare R2 presign', () => {
    expect(() =>
      validateUploadRequest({
        purpose: 'product_photo',
        contentType: 'image/svg+xml',
        contentLength: 1024,
      }),
    ).toThrow('UNSUPPORTED_CONTENT_TYPE');

    expect(() =>
      validateUploadRequest({
        purpose: 'claim_photo',
        contentType: 'image/jpeg',
        contentLength: 9 * 1024 * 1024,
      }),
    ).toThrow('INVALID_CONTENT_LENGTH');

    expect(
      validateUploadRequest({
        purpose: 'vendor_kyc',
        contentType: 'application/pdf',
        contentLength: 2 * 1024 * 1024,
      }),
    ).toEqual({ bucket: 'private', targetBucketAfterApproval: 'private', extension: 'pdf' });
  });
});
