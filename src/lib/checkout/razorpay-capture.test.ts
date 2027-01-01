import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  findCapturedPaymentForOrder,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from './razorpay-capture';

describe('Razorpay signature & capture verification helpers', () => {
  it('verifies valid Razorpay Checkout HMAC-SHA256 signatures and rejects tampered payloads', () => {
    const secret = 'rzp_test_secret_1234567890';
    const orderId = 'order_UIyPRlhZwDadGi';
    const paymentId = 'pay_UIyRIN8W1HA55w';
    const validSig = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
        keySecret: secret,
      }),
    ).toBe(true);

    // Tampered payment ID
    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_TAMPERED000001',
        razorpaySignature: validSig,
        keySecret: secret,
      }),
    ).toBe(false);

    // Tampered order ID
    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: 'order_OTHER00000001',
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
        keySecret: secret,
      }),
    ).toBe(false);

    // Wrong secret or malformed length
    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: 'short',
        keySecret: secret,
      }),
    ).toBe(false);
  });

  it('verifies Razorpay Webhook HMAC-SHA256 signatures strictly', () => {
    const secret = 'whsec_test_987654';
    const rawBody = JSON.stringify({ event: 'payment.captured', payload: {} });
    const sig = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

    expect(verifyRazorpayWebhookSignature(rawBody, sig, secret)).toBe(true);
    expect(verifyRazorpayWebhookSignature(`${rawBody} `, sig, secret)).toBe(false);
    expect(verifyRazorpayWebhookSignature(rawBody, null, secret)).toBe(false);
  });

  it('selects only a captured, non-failed payment matching the exact Razorpay order ID', () => {
    const orderId = 'order_UIyPRlhZwDadGi';
    const payments = [
      {
        id: 'pay_failed',
        order_id: orderId,
        amount: 8400,
        currency: 'INR',
        method: 'card',
        status: 'failed',
        captured: false,
      },
      {
        id: 'pay_wrong_order',
        order_id: 'order_OTHER',
        amount: 8400,
        currency: 'INR',
        method: 'upi',
        status: 'captured',
        captured: true,
      },
      {
        id: 'pay_authorized',
        order_id: orderId,
        amount: 8400,
        currency: 'INR',
        method: 'upi',
        status: 'authorized',
        captured: false,
      },
      {
        id: 'pay_ok',
        order_id: orderId,
        amount: 8400,
        currency: 'INR',
        method: 'card',
        status: 'captured',
        captured: true,
      },
    ];

    expect(findCapturedPaymentForOrder(payments, orderId)?.id).toBe('pay_ok');
    expect(findCapturedPaymentForOrder(payments.slice(0, 3), orderId)).toBeNull();
  });
});
