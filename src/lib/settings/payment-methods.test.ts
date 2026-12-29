import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PAYMENT_SUPPORT_SETTINGS,
  paymentSupportSettingsSchema,
  resolveAvailablePaymentMethods,
  resolveSelectedPaymentMode,
} from './payment-links';

describe('Checkout payment method availability & toggles', () => {
  it('enables both Razorpay and Direct UPI at the same price when both toggles are ON and keys are configured', () => {
    const availability = resolveAvailablePaymentMethods({
      settings: { enable_manual_upi: true, enable_razorpay: true },
      razorpayConfigured: true,
    });

    expect(availability).toEqual({
      razorpayConfigured: true,
      razorpayEnabled: true,
      manualUpiEnabled: true,
      methods: ['RAZORPAY', 'MANUAL_UPI'],
      defaultMethod: 'RAZORPAY',
    });

    expect(
      resolveSelectedPaymentMode({ requestedMethod: null, availability }),
    ).toBe('RAZORPAY');
    expect(
      resolveSelectedPaymentMode({ requestedMethod: 'MANUAL_UPI', availability }),
    ).toBe('MANUAL_UPI');
    expect(
      resolveSelectedPaymentMode({ requestedMethod: 'RAZORPAY', availability }),
    ).toBe('RAZORPAY');
  });

  it('falls back to Direct UPI only when Razorpay keys are not set and blocks forced Razorpay requests', () => {
    const availability = resolveAvailablePaymentMethods({
      settings: { enable_manual_upi: true, enable_razorpay: true },
      razorpayConfigured: false,
    });

    expect(availability.methods).toEqual(['MANUAL_UPI']);
    expect(availability.defaultMethod).toBe('MANUAL_UPI');
    expect(
      resolveSelectedPaymentMode({ requestedMethod: null, availability }),
    ).toBe('MANUAL_UPI');
    expect(() =>
      resolveSelectedPaymentMode({ requestedMethod: 'RAZORPAY', availability }),
    ).toThrow('PAYMENT_METHOD_UNAVAILABLE');
  });

  it('respects disabling Razorpay even when keys are configured, and disabling Direct UPI when Razorpay is active', () => {
    const manualOnly = resolveAvailablePaymentMethods({
      settings: { enable_manual_upi: true, enable_razorpay: false },
      razorpayConfigured: true,
    });
    expect(manualOnly.methods).toEqual(['MANUAL_UPI']);
    expect(() =>
      resolveSelectedPaymentMode({ requestedMethod: 'RAZORPAY', availability: manualOnly }),
    ).toThrow('PAYMENT_METHOD_UNAVAILABLE');

    const razorpayOnly = resolveAvailablePaymentMethods({
      settings: { enable_manual_upi: false, enable_razorpay: true },
      razorpayConfigured: true,
    });
    expect(razorpayOnly.methods).toEqual(['RAZORPAY']);
    expect(() =>
      resolveSelectedPaymentMode({ requestedMethod: 'MANUAL_UPI', availability: razorpayOnly }),
    ).toThrow('PAYMENT_METHOD_UNAVAILABLE');
  });

  it('blocks checkout cleanly when both payment methods are disabled', () => {
    const none = resolveAvailablePaymentMethods({
      settings: { enable_manual_upi: false, enable_razorpay: false },
      razorpayConfigured: true,
    });
    expect(none.methods).toEqual([]);
    expect(none.defaultMethod).toBeNull();
    expect(() =>
      resolveSelectedPaymentMode({ requestedMethod: null, availability: none }),
    ).toThrow('NO_PAYMENT_METHODS_ENABLED');
  });

  it('defaults legacy DB settings rows without payment toggles to both enabled', () => {
    const parsed = paymentSupportSettingsSchema.parse({
      upi_id: DEFAULT_PAYMENT_SUPPORT_SETTINGS.upi_id,
      upi_payee_name: DEFAULT_PAYMENT_SUPPORT_SETTINGS.upi_payee_name,
      whatsapp_number: DEFAULT_PAYMENT_SUPPORT_SETTINGS.whatsapp_number,
      support_email: DEFAULT_PAYMENT_SUPPORT_SETTINGS.support_email,
    });
    expect(parsed.enable_manual_upi).toBe(true);
    expect(parsed.enable_razorpay).toBe(true);
  });
});
