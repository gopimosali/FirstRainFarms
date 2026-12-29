import { afterEach, describe, expect, it } from 'vitest';
import { getAuthUserAdditionalFieldsConfig, PROTECTED_USER_FIELDS } from '@/lib/auth/auth';
import {
  buildSyntheticPhoneEmail,
  isDeliverableEmail,
  isSyntheticPhoneEmail,
  normalizeIndianPhoneE164,
  normalizeShippingPhoneE164,
} from '@/lib/auth/email-guard';
import {
  isStepUpFresh,
  signGuestCookieValue,
  STEP_UP_MAX_AGE_MS,
  verifyGuestCookieValue,
} from '@/lib/auth/guards';
import {
  isLineEligibleForPromotionScope,
  selectExportShippingSlab,
} from '@/lib/checkout/engine';
import {
  generateSkuFromParts,
  generateVariationCombinations,
  slugifyProductName,
} from '@/components/console/product-editor/types';
import {
  buildAdminNavGroups,
  buildStaffNavGroups,
  buildVendorNavGroups,
} from '@/lib/console/navigation';
import { resetEnvCacheForTests } from '@/lib/env';
import { checkSlidingLimit, resetRedisCacheForTests } from '@/lib/security/rate-limit';
import { serializeJsonLd, stripMarkdownToPlainText } from '@/lib/security/safe-json';
import {
  buildUpiDeepLink,
  buildWhatsAppLink,
  canOrderAcceptManualPayment,
  isPlaceholderUpiId,
  MANUAL_PAYMENT_HOLD_MS,
  parseRupeesToPaise,
  paymentSupportSettingsSchema,
  resolveManualPaymentWindow,
} from '@/lib/settings/storefront-settings';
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

  describe('Re-analysis P0/P1/P2 Security & Correctness Guards', () => {
    const origEnv = { ...process.env };
    afterEach(() => {
      process.env = { ...origEnv };
      resetEnvCacheForTests();
      resetRedisCacheForTests();
    });

    it('detects synthetic phone-only emails so staff invites & email sends always reject them', () => {
      const synth = buildSyntheticPhoneEmail('+919876543210');
      expect(isSyntheticPhoneEmail(synth)).toBe(true);
      expect(isDeliverableEmail(synth, false)).toBe(false);
      expect(isSyntheticPhoneEmail('farmer@firstrainfarms.com')).toBe(false);
      expect(isDeliverableEmail('farmer@firstrainfarms.com', false)).toBe(true);
    });

    it('fails closed in production when Upstash Redis rate limiter is not configured', async () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      delete process.env.NEXT_PHASE;
      process.env.DATABASE_URL = 'postgres://user:pass@localhost:5432/db';
      process.env.BETTER_AUTH_SECRET = 'a'.repeat(36);
      process.env.GUEST_COOKIE_SECRET = 'b'.repeat(36);
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      delete process.env.KV_REST_API_URL;
      delete process.env.KV_REST_API_TOKEN;
      resetEnvCacheForTests();
      resetRedisCacheForTests();

      const res = await checkSlidingLimit({
        prefix: 'otp:phone',
        identifier: '+919876543210',
        requests: 3,
        window: '15 m',
      });
      expect(res.allowed).toBe(false);
      expect(res.unavailable).toBe(true);
      expect(res.reason).toBe('RATE_LIMITER_UNAVAILABLE');
    });

    it('requires an explicit fresh stepUpVerifiedAt timestamp rather than session age alone', () => {
      const now = 1_750_000_000_000;
      expect(isStepUpFresh(null, now)).toBe(false);
      expect(isStepUpFresh(new Date(now - 5 * 60 * 1000), now)).toBe(true);
      expect(isStepUpFresh(new Date(now - STEP_UP_MAX_AGE_MS - 1000), now)).toBe(false);
    });

    it('rejects export parcels exceeding the highest configured weight slab instead of falling back', () => {
      const slabs = [
        { minWeightGrams: 1, maxWeightGrams: 2000, baseRatePaise: 249900 },
        { minWeightGrams: 2001, maxWeightGrams: 5000, baseRatePaise: 399900 },
      ];
      expect(selectExportShippingSlab(slabs, 1800).baseRatePaise).toBe(249900);
      expect(selectExportShippingSlab(slabs, 4500).baseRatePaise).toBe(399900);
      expect(() => selectExportShippingSlab(slabs, 8500)).toThrow('EXPORT_WEIGHT_LIMIT_EXCEEDED');
    });

    it('enforces promotion scope (ALL / CATEGORY / PRODUCT / VENDOR) per cart line', () => {
      const line = { productId: 'p1', categoryId: 'c1', vendorId: 'v1' };
      expect(isLineEligibleForPromotionScope(line, 'ALL', null)).toBe(true);
      expect(isLineEligibleForPromotionScope(line, 'PRODUCT', ['p1', 'p2'])).toBe(true);
      expect(isLineEligibleForPromotionScope(line, 'PRODUCT', ['p2'])).toBe(false);
      expect(isLineEligibleForPromotionScope(line, 'CATEGORY', ['c1'])).toBe(true);
      expect(isLineEligibleForPromotionScope(line, 'VENDOR', ['v2'])).toBe(false);
    });

    it('builds valid dynamic UPI deep links (exact, custom, open amount), parses rupees to paise, and validates UPI settings', () => {
      const upiUrl = buildUpiDeepLink({
        upiId: 'firstrainfarms@okhdfcbank',
        payeeName: 'First Rain Farms',
        amountPaise: 129900,
        orderNumber: 'FRF-2026-000104',
      });
      expect(upiUrl.startsWith('upi://pay?')).toBe(true);
      expect(upiUrl).toContain('pa=firstrainfarms%40okhdfcbank');
      expect(upiUrl).toContain('pn=First%20Rain%20Farms');
      expect(upiUrl).toContain('am=1299.00');
      expect(upiUrl).toContain('cu=INR');
      expect(upiUrl).toContain('tn=First%20Rain%20Farms%20FRF-2026-000104');

      // Custom amount + custom note
      const customUpiUrl = buildUpiDeepLink({
        upiId: 'firstrainfarms@okhdfcbank',
        payeeName: 'First Rain Farms',
        amountPaise: 49950,
        note: 'Diwali Gift Box',
      });
      expect(customUpiUrl).toContain('am=499.50');
      expect(customUpiUrl).toContain('tn=Diwali%20Gift%20Box');

      // Open amount omits am=
      const openAmountUrl = buildUpiDeepLink({
        upiId: 'firstrainfarms@okhdfcbank',
        payeeName: 'First Rain Farms',
        amountPaise: null,
      });
      expect(openAmountUrl).not.toContain('am=');
      expect(openAmountUrl).toContain('cu=INR');

      // Integer paise parser (no float drift)
      expect(parseRupeesToPaise('499')).toBe(49900);
      expect(parseRupeesToPaise('1,250.50')).toBe(125050);
      expect(parseRupeesToPaise('₹ 19.99')).toBe(1999);
      expect(parseRupeesToPaise('0')).toBeNull();
      expect(parseRupeesToPaise('-10')).toBeNull();
      expect(parseRupeesToPaise('12.345')).toBeNull();
      expect(parseRupeesToPaise('')).toBeNull();

      expect(isPlaceholderUpiId('firstrainfarms@upi')).toBe(true);
      expect(isPlaceholderUpiId('firstrainfarms@okhdfcbank')).toBe(false);

      const waUrl = buildWhatsAppLink('9876543210', 'Order FRF-2026-000104 paid');
      expect(waUrl).toBe('https://wa.me/919876543210?text=Order%20FRF-2026-000104%20paid');

      // Validates real UPI IDs without requiring legacy bank fields, and strips legacy bank keys
      const parsed = paymentSupportSettingsSchema.safeParse({
        upi_id: 'firstrainfarms@okhdfcbank',
        upi_payee_name: 'First Rain Farms',
        bank_account_name: 'Legacy Bank Field',
        whatsapp_number: '+919876543210',
        support_email: 'care@firstrainfarms.com',
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect('bank_account_name' in parsed.data).toBe(false);
      }

      // Rejects malformed UPI IDs missing @handle
      const invalidUpi = paymentSupportSettingsSchema.safeParse({
        upi_id: 'not-a-upi-id',
        upi_payee_name: 'First Rain Farms',
        whatsapp_number: '+919876543210',
        support_email: 'care@firstrainfarms.com',
      });
      expect(invalidUpi.success).toBe(false);

      // Manual UPI payment prompt must ONLY appear for active PENDING non-cancelled orders
      expect(
        canOrderAcceptManualPayment({
          paymentStatus: 'PENDING',
          fulfillmentStatus: 'UNFULFILLED',
          paymentMethod: 'MANUAL_UPI',
          razorpayOrderId: null,
          amountDuePaise: 49900,
        }),
      ).toBe(true);
      expect(
        canOrderAcceptManualPayment({
          paymentStatus: 'EXPIRED',
          fulfillmentStatus: 'CANCELLED',
          paymentMethod: 'MANUAL_UPI',
          razorpayOrderId: null,
          amountDuePaise: 49900,
        }),
      ).toBe(false);
      expect(
        canOrderAcceptManualPayment({
          paymentStatus: 'PENDING',
          fulfillmentStatus: 'CANCELLED',
          paymentMethod: 'MANUAL_UPI',
          razorpayOrderId: null,
          amountDuePaise: 49900,
        }),
      ).toBe(false);
      expect(
        canOrderAcceptManualPayment({
          paymentStatus: 'FAILED',
          fulfillmentStatus: 'UNFULFILLED',
          paymentMethod: 'MANUAL_UPI',
          razorpayOrderId: null,
          amountDuePaise: 49900,
        }),
      ).toBe(false);
      expect(
        canOrderAcceptManualPayment({
          paymentStatus: 'PAID',
          fulfillmentStatus: 'UNFULFILLED',
          paymentMethod: 'MANUAL_UPI',
          razorpayOrderId: null,
          amountDuePaise: 49900,
        }),
      ).toBe(false);
      expect(
        canOrderAcceptManualPayment({
          paymentStatus: 'REFUNDED',
          fulfillmentStatus: 'DELIVERED',
          paymentMethod: 'MANUAL_UPI',
          razorpayOrderId: null,
          amountDuePaise: 49900,
        }),
      ).toBe(false);

      // Reservation-aware manual payment window blocks expired 24h holds even before cron runs
      const nowMs = 1_750_000_000_000;
      expect(
        resolveManualPaymentWindow({
          paymentStatus: 'PENDING',
          fulfillmentStatus: 'UNFULFILLED',
          paymentMethod: 'MANUAL_UPI',
          razorpayOrderId: null,
          amountDuePaise: 49900,
          createdAt: new Date(nowMs - 60_000),
          heldExpiresAtList: [new Date(nowMs + 3_600_000), new Date(nowMs + 7_200_000)],
          hasExpiredHold: false,
          nowMs,
        }),
      ).toEqual({
        canPayViaUpi: true,
        reservationExpired: false,
        reservationExpiresAt: new Date(nowMs + 3_600_000),
      });

      expect(
        resolveManualPaymentWindow({
          paymentStatus: 'PENDING',
          fulfillmentStatus: 'UNFULFILLED',
          paymentMethod: 'MANUAL_UPI',
          razorpayOrderId: null,
          amountDuePaise: 49900,
          createdAt: new Date(nowMs - MANUAL_PAYMENT_HOLD_MS - 60_000),
          heldExpiresAtList: [new Date(nowMs - 60_000)],
          hasExpiredHold: false,
          nowMs,
        }),
      ).toEqual({
        canPayViaUpi: false,
        reservationExpired: true,
        reservationExpiresAt: new Date(nowMs - 60_000),
      });

      expect(
        resolveManualPaymentWindow({
          paymentStatus: 'PENDING',
          fulfillmentStatus: 'UNFULFILLED',
          paymentMethod: 'MANUAL_UPI',
          razorpayOrderId: null,
          amountDuePaise: 49900,
          createdAt: new Date(nowMs - 3_600_000),
          heldExpiresAtList: [],
          hasExpiredHold: true,
          nowMs,
        }),
      ).toEqual({
        canPayViaUpi: false,
        reservationExpired: true,
        reservationExpiresAt: null,
      });

      expect(
        resolveManualPaymentWindow({
          paymentStatus: 'PAID',
          fulfillmentStatus: 'UNFULFILLED',
          paymentMethod: 'MANUAL_UPI',
          razorpayOrderId: null,
          amountDuePaise: 49900,
          createdAt: new Date(nowMs - 60_000),
          heldExpiresAtList: [],
          hasExpiredHold: false,
          nowMs,
        }),
      ).toEqual({
        canPayViaUpi: false,
        reservationExpired: false,
        reservationExpiresAt: null,
      });
    });

    it('filters Admin & Staff console navigation strictly by granted permissions', () => {
      const reviewerNav = buildAdminNavGroups(new Set(['products:read', 'products:approve']));
      const reviewerHrefs = reviewerNav.flatMap((g) => g.items.map((i) => i.href));
      expect(reviewerHrefs).toContain('/admin/products');
      expect(reviewerHrefs).not.toContain('/admin/orders');
      expect(reviewerHrefs).not.toContain('/admin/staff');

      const staffNav = buildStaffNavGroups(new Set(['claims:resolve']));
      const staffHrefs = staffNav.flatMap((g) => g.items.map((i) => i.href));
      expect(staffHrefs).toContain('/staff/support');
      expect(staffHrefs).not.toContain('/staff/approvals');
      expect(staffHrefs).not.toContain('/staff/fulfillment');

      const vendorNav = buildVendorNavGroups(
        new Set(['products:read', 'products:write', 'media:manage', 'orders:read', 'orders:fulfill']),
        { pendingOrders: 3 },
      );
      const vendorHrefs = vendorNav.flatMap((g) => g.items.map((i) => i.href));
      expect(vendorHrefs).toEqual([
        '/vendor',
        '/vendor/products',
        '/vendor/media',
        '/vendor/reviews',
        '/vendor/orders',
        '/vendor/payouts',
        '/vendor/profile',
      ]);
    });

    it('generates clean product slugs, SKUs, and Cartesian variation combinations', () => {
      expect(slugifyProductName('A2 Bilona Cow Ghee (500 ml)')).toBe('a2-bilona-cow-ghee-500-ml');
      expect(generateSkuFromParts('Salem Turmeric', '250g Pouch')).toBe('FRF-SALEMT-250GPO');
      expect(generateSkuFromParts('Drumsticks', '500g Kraft Pack', 'Ambaripet')).toBe(
        'FRF-AMBA-DRUMST-500GKR',
      );
      expect(generateSkuFromParts('Drumsticks', '500g Kraft Pack', 'Tenali, Guntur')).toBe(
        'FRF-TENA-DRUMST-500GKR',
      );
      expect(
        generateVariationCombinations([
          { name: 'Size', values: ['250g', '500g'] },
          { name: 'Packaging', values: ['Glass Jar', 'Export PET'] },
        ]),
      ).toEqual([
        '250g · Glass Jar',
        '250g · Export PET',
        '500g · Glass Jar',
        '500g · Export PET',
      ]);
    });
  });
});
