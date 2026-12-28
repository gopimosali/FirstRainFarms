import { describe, expect, it } from 'vitest';
import {
  buildSyntheticPhoneEmail,
  isDeliverableEmail,
  normalizeIndianPhoneE164,
} from './email-guard';
import { signGuestCookieValue, verifyGuestCookieValue } from './guards';
import { ALL_PERMISSIONS, PERMISSIONS, ROLE_TEMPLATES, validatePermissions } from './permissions';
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
    expect(
      validatePermissions([
        PERMISSIONS.ORDERS_READ,
        PERMISSIONS.ORDERS_FULFILL,
        PERMISSIONS.PAYMENTS_VERIFY,
        PERMISSIONS.SETTINGS_MANAGE,
      ]),
    ).toEqual(['orders:read', 'orders:fulfill', 'payments:verify', 'settings:manage']);
    expect(() => validatePermissions(['orders:read', 'super:root'])).toThrow(
      'Invalid permission keys',
    );
  });

  it('enforces least-privilege separation across role templates', () => {
    expect(ALL_PERMISSIONS.size).toBe(21);
    expect(new Set(ROLE_TEMPLATES.super_admin?.permissions ?? []).size).toBe(ALL_PERMISSIONS.size);

    // Vendors must never receive global taxonomy, settings, payment verification, or customer directory keys
    const vendorPerms = new Set(ROLE_TEMPLATES.vendor?.permissions ?? []);
    expect(vendorPerms.has(PERMISSIONS.MEDIA_MANAGE)).toBe(true);
    expect(vendorPerms.has(PERMISSIONS.CATEGORIES_MANAGE)).toBe(false);
    expect(vendorPerms.has(PERMISSIONS.SETTINGS_MANAGE)).toBe(false);
    expect(vendorPerms.has(PERMISSIONS.PAYMENTS_VERIFY)).toBe(false);
    expect(vendorPerms.has(PERMISSIONS.CUSTOMERS_READ)).toBe(false);
    expect(vendorPerms.has(PERMISSIONS.PRODUCTS_APPROVE)).toBe(false);

    // Warehouse fulfillment staff can pack/dispatch, but cannot verify manual UPI payments or edit store settings
    const fulfillPerms = new Set(ROLE_TEMPLATES.fulfillment_staff?.permissions ?? []);
    expect(fulfillPerms.has(PERMISSIONS.ORDERS_FULFILL)).toBe(true);
    expect(fulfillPerms.has(PERMISSIONS.PAYMENTS_VERIFY)).toBe(false);
    expect(fulfillPerms.has(PERMISSIONS.SETTINGS_MANAGE)).toBe(false);

    // Vendor-scoped validation rejects platform-wide admin permissions
    expect(() =>
      validatePermissions([PERMISSIONS.PRODUCTS_READ, PERMISSIONS.SETTINGS_MANAGE], {
        vendorScoped: true,
      }),
    ).toThrow('Vendor accounts cannot be granted platform-wide permissions');
    expect(
      validatePermissions([PERMISSIONS.PRODUCTS_READ, PERMISSIONS.MEDIA_MANAGE], {
        vendorScoped: true,
      }),
    ).toEqual(['products:read', 'media:manage']);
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
        purpose: 'review_photo',
        contentType: 'image/webp',
        contentLength: 1024 * 512,
      }),
    ).toEqual({ bucket: 'private', targetBucketAfterApproval: 'public', extension: 'webp' });

    expect(() =>
      validateUploadRequest({
        purpose: 'review_photo',
        contentType: 'image/svg+xml',
        contentLength: 512,
      }),
    ).toThrow('UNSUPPORTED_CONTENT_TYPE');

    expect(
      validateUploadRequest({
        purpose: 'vendor_kyc',
        contentType: 'application/pdf',
        contentLength: 2 * 1024 * 1024,
      }),
    ).toEqual({ bucket: 'private', targetBucketAfterApproval: 'private', extension: 'pdf' });
  });
});
