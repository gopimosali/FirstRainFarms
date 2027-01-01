import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PAYMENT_SUPPORT_SETTINGS,
  paymentSupportSettingsSchema,
  resolveAvailablePaymentMethods,
  resolveSelectedPaymentMode,
} from './payment-links';

describe('Checkout payment availability (Razorpay-only)', () => {
  it('enables Razorpay when toggle is ON and keys are configured', () => {
    const availability = resolveAvailablePaymentMethods({
      settings: { enable_razorpay: true },
      razorpayConfigured: true,
    });

    expect(availability).toEqual({
      razorpayConfigured: true,
      razorpayEnabled: true,
      methods: ['RAZORPAY'],
      defaultMethod: 'RAZORPAY',
    });

    expect(resolveSelectedPaymentMode({ availability })).toBe('RAZORPAY');
  });

  it('pauses checkout cleanly when Razorpay keys are not set', () => {
    const availability = resolveAvailablePaymentMethods({
      settings: { enable_razorpay: true },
      razorpayConfigured: false,
    });

    expect(availability.razorpayEnabled).toBe(false);
    expect(availability.methods).toEqual([]);
    expect(availability.defaultMethod).toBeNull();
    expect(() => resolveSelectedPaymentMode({ availability })).toThrow(
      'NO_PAYMENT_METHODS_ENABLED',
    );
  });

  it('pauses checkout cleanly when Razorpay toggle is disabled in Admin Settings', () => {
    const paused = resolveAvailablePaymentMethods({
      settings: { enable_razorpay: false },
      razorpayConfigured: true,
    });

    expect(paused.razorpayEnabled).toBe(false);
    expect(paused.methods).toEqual([]);
    expect(paused.defaultMethod).toBeNull();
    expect(() => resolveSelectedPaymentMode({ availability: paused })).toThrow(
      'NO_PAYMENT_METHODS_ENABLED',
    );
  });

  it('strips legacy manual UPI/bank fields from existing DB settings rows and defaults enable_razorpay to true', () => {
    const parsed = paymentSupportSettingsSchema.parse({
      upi_id: 'legacy@upi',
      upi_payee_name: 'Legacy Payee',
      enable_manual_upi: true,
      whatsapp_number: DEFAULT_PAYMENT_SUPPORT_SETTINGS.whatsapp_number,
      support_email: DEFAULT_PAYMENT_SUPPORT_SETTINGS.support_email,
    });
    expect(parsed.enable_razorpay).toBe(true);
    expect('upi_id' in parsed).toBe(false);
    expect('enable_manual_upi' in parsed).toBe(false);
  });
});
