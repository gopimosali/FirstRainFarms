import { describe, expect, it } from 'vitest';
import { getAuthUserAdditionalFieldsConfig, PROTECTED_USER_FIELDS } from '@/lib/auth/auth';
import { normalizeIndianPhoneE164, normalizeShippingPhoneE164 } from '@/lib/auth/email-guard';
import { signGuestCookieValue, verifyGuestCookieValue } from '@/lib/auth/guards';
import { serializeJsonLd, stripMarkdownToPlainText } from '@/lib/security/safe-json';
import { verifyFileMagicBytes } from '@/lib/storage/r2';
import {
  calculateBillableWeightGrams,
  calculateLineGst,
  calculateRefundWaterfall,
  resolveGstStateCode,
} from '@/lib/tax/gst';

describe('Principal Security Review Regression Suite', () => {
  it('S1: marks all privilege-sensitive Better Auth user fields as input: false', () => {
    const config = getAuthUserAdditionalFieldsConfig();
    for (const field of PROTECTED_USER_FIELDS) {
      expect(config[field].input).toBe(false);
    }
  });

  it('S2: safely neutralizes </script> and line separators in JSON-LD serialization', () => {
    const payload = {
      name: 'Ghee </script><script>alert(1)</script>',
      note: 'a\u2028b\u2029c & >',
    };
    const serialized = serializeJsonLd(payload);
    expect(serialized).not.toContain('</script>');
    expect(serialized).toContain('\\u003c/script\\u003e');
    expect(serialized).toContain('\\u2028');
    expect(serialized).toContain('\\u2029');
  });

  it('S3: restricts OTP phone normalization strictly to Indian +91 mobiles', () => {
    expect(normalizeIndianPhoneE164('9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhoneE164('+91 98765-43210')).toBe('+919876543210');
    expect(() => normalizeIndianPhoneE164('+14155551234')).toThrow('INVALID_INDIAN_MOBILE_NUMBER');
    expect(() => normalizeIndianPhoneE164('+447911123456')).toThrow('INVALID_INDIAN_MOBILE_NUMBER');
    // Shipping phones for international exports are allowed separately
    expect(normalizeShippingPhoneE164('+1 (415) 555-1234', 'US')).toBe('+14155551234');
  });

  it('S8: verifies real JPEG/PNG/WebP/PDF magic bytes and rejects spoofed SVG payloads', () => {
    const fakeSvgAsJpg = new TextEncoder().encode('<svg onload="alert(1)"></svg>');
    expect(verifyFileMagicBytes(fakeSvgAsJpg, 'image/jpeg')).toBe(false);
    expect(verifyFileMagicBytes(fakeSvgAsJpg, 'image/png')).toBe(false);

    const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(verifyFileMagicBytes(validJpeg, 'image/jpeg')).toBe(true);

    const validPdf = new TextEncoder().encode('%PDF-1.7\n1 0 obj');
    expect(verifyFileMagicBytes(validPdf, 'application/pdf')).toBe(true);
  });

  it('S11: guest cookie HMAC enforces expiry and supports seamless key rotation', () => {
    const oldSecret = 'old-secret-key-at-least-32-bytes-long-1111';
    const newSecret = 'new-secret-key-at-least-32-bytes-long-2222';
    const signed = signGuestCookieValue('order-123', oldSecret, {
      ttlSeconds: 3600,
      nowSec: 1_700_000_000,
    });

    // Valid during rotation window with previous key
    expect(
      verifyGuestCookieValue(
        signed,
        { current: newSecret, previous: oldSecret },
        { nowSec: 1_700_000_500 },
      ),
    ).toBe('order-123');

    // Rejected once expired
    expect(
      verifyGuestCookieValue(
        signed,
        { current: newSecret, previous: oldSecret },
        { nowSec: 1_700_005_000 },
      ),
    ).toBeNull();
  });

  it('F9 & F10: normalizes GST 2-digit state codes and validates integer/non-negative inputs', () => {
    expect(resolveGstStateCode('Andhra Pradesh')).toBe('37');
    expect(resolveGstStateCode('AP')).toBe('37');
    expect(resolveGstStateCode('37')).toBe('37');

    // "Andhra Pradesh" vs "AP" must resolve identically to intra-state CGST + SGST
    const intra = calculateLineGst({
      lineTotalPaise: 11200,
      gstRateBps: 1200,
      originState: 'Andhra Pradesh',
      destinationState: 'AP',
      isExport: false,
    });
    expect(intra.igstPaise).toBe(0);
    expect(intra.cgstPaise + intra.sgstPaise).toBe(intra.gstAmountPaise);

    // F10 input validation guards
    expect(() =>
      calculateRefundWaterfall({
        requestedRefundPaise: -100,
        capturedRazorpayPaise: 1000,
        alreadyRefundedRazorpayPaise: 0,
        walletUsedPaise: 0,
        alreadyRefundedWalletPaise: 0,
      }),
    ).toThrow();

    expect(() =>
      calculateBillableWeightGrams({
        deadWeightGrams: -50,
        lengthCm: 10,
        widthCm: 10,
        heightCm: 10,
      }),
    ).toThrow();
  });

  it('F18: strips Markdown formatting cleanly for Google Merchant feeds', () => {
    expect(stripMarkdownToPlainText('**Pure** _Bilona_ [Ghee](https://example.com)')).toBe(
      'Pure Bilona Ghee',
    );
  });
});
