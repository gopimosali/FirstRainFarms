import { describe, expect, it } from 'vitest';
import {
  allocateProportionalDiscount,
  calculateBillableWeightGrams,
  calculateInvoiceTaxTotals,
  calculateLineGst,
  calculateRefundWaterfall,
  calculateShippingGst,
  calculateShippingGstBreakdown,
} from './gst';

describe('Indian GST & Financial Math (Integer Paise)', () => {
  it('splits intra-state odd-paisa GST cleanly with zero rounding loss', () => {
    // ₹100.00 inclusive of 5% GST => taxable = round(10000*10000/10500) = 9524, gst = 476 (even)
    // ₹21.00 inclusive of 5% GST => taxable = 2000, gst = 100
    // ₹10.01 (1001 paise) inclusive of 12% GST => taxable = round(10010000/11200) = 894, gst = 107 (ODD!)
    const res = calculateLineGst({
      lineTotalPaise: 1001,
      gstRateBps: 1200,
      originState: 'Andhra Pradesh',
      destinationState: 'andhra pradesh',
      isExport: false,
    });
    expect(res.gstAmountPaise).toBe(107);
    expect(res.cgstPaise).toBe(53);
    expect(res.sgstPaise).toBe(54);
    expect(res.igstPaise).toBe(0);
    expect(res.cgstPaise + res.sgstPaise).toBe(res.gstAmountPaise);
    expect(res.taxableValuePaise + res.gstAmountPaise).toBe(res.lineTotalPaise);
  });

  it('assigns 100% IGST for inter-state domestic shipments', () => {
    const res = calculateLineGst({
      lineTotalPaise: 89900,
      gstRateBps: 1200,
      originState: 'Andhra Pradesh',
      destinationState: 'Maharashtra',
      isExport: false,
    });
    expect(res.cgstPaise).toBe(0);
    expect(res.sgstPaise).toBe(0);
    expect(res.igstPaise).toBe(res.gstAmountPaise);
    expect(res.taxableValuePaise + res.igstPaise).toBe(89900);
  });

  it('applies 0% zero-rated GST under LUT for international exports', () => {
    const res = calculateLineGst({
      lineTotalPaise: 125000,
      gstRateBps: 1200,
      originState: 'Andhra Pradesh',
      destinationState: 'US',
      isExport: true,
    });
    expect(res.gstAmountPaise).toBe(0);
    expect(res.cgstPaise).toBe(0);
    expect(res.sgstPaise).toBe(0);
    expect(res.igstPaise).toBe(0);
    expect(res.taxableValuePaise).toBe(125000);
  });

  it('applies composite-supply highest item GST rate to domestic shipping and 0% on exports', () => {
    const domestic = calculateShippingGst({
      shippingFeePaise: 8900,
      itemGstRatesBps: [0, 500, 1200],
      isExport: false,
    });
    expect(domestic.shippingGstRateBps).toBe(1200);
    expect(domestic.shippingTaxPaise).toBeGreaterThan(0);

    const intl = calculateShippingGst({
      shippingFeePaise: 240000,
      itemGstRatesBps: [500, 1200],
      isExport: true,
    });
    expect(intl.shippingGstRateBps).toBe(0);
    expect(intl.shippingTaxPaise).toBe(0);
  });

  it('breaks down domestic shipping GST into exact intra-state CGST+SGST or inter-state IGST and folds into invoice totals', () => {
    const intra = calculateShippingGstBreakdown({
      shippingFeePaise: 7900,
      shippingGstRateBps: 500,
      originState: 'Andhra Pradesh',
      destinationState: 'AP',
      isExport: false,
    });
    expect(intra.taxableValuePaise + intra.cgstPaise + intra.sgstPaise).toBe(7900);
    expect(intra.igstPaise).toBe(0);
    expect(intra.cgstPaise + intra.sgstPaise).toBe(intra.gstAmountPaise);

    const inter = calculateShippingGstBreakdown({
      shippingFeePaise: 9900,
      shippingGstRateBps: 1200,
      originState: '37',
      destinationState: 'Karnataka',
      isExport: false,
    });
    expect(inter.taxableValuePaise + inter.igstPaise).toBe(9900);
    expect(inter.cgstPaise).toBe(0);
    expect(inter.sgstPaise).toBe(0);

    const item = calculateLineGst({
      lineTotalPaise: 89900,
      gstRateBps: 500,
      originState: '37',
      destinationState: '37',
      isExport: false,
    });
    const invoiceTotals = calculateInvoiceTaxTotals({
      items: [item],
      shippingFeePaise: 7900,
      shippingGstRateBps: 500,
      originState: '37',
      destinationState: '37',
      isExport: false,
    });
    expect(
      invoiceTotals.taxableTotalPaise +
        invoiceTotals.cgstTotalPaise +
        invoiceTotals.sgstTotalPaise +
        invoiceTotals.igstTotalPaise,
    ).toBe(89900 + 7900);
  });

  it('allocates cart-level coupons proportionally to the exact paisa', () => {
    const alloc = allocateProportionalDiscount([33300, 33300, 33400], 15000);
    expect(alloc.reduce((s, v) => s + v, 0)).toBe(15000);
    // Largest line (33400) absorbs the remainder
    expect(alloc[2]).toBeGreaterThanOrEqual(alloc[0] ?? 0);
  });

  it('enforces deterministic Razorpay-first then Wallet refund waterfall', () => {
    // ₹1,000 order paid via ₹700 Razorpay + ₹300 Wallet -> full refund of ₹1,000
    const full = calculateRefundWaterfall({
      requestedRefundPaise: 100000,
      capturedRazorpayPaise: 70000,
      alreadyRefundedRazorpayPaise: 0,
      walletUsedPaise: 30000,
      alreadyRefundedWalletPaise: 0,
    });
    expect(full).toEqual({ razorpayRefundPaise: 70000, walletRefundPaise: 30000 });

    // Exceeding max refundable throws
    expect(() =>
      calculateRefundWaterfall({
        requestedRefundPaise: 50000,
        capturedRazorpayPaise: 70000,
        alreadyRefundedRazorpayPaise: 70000,
        walletUsedPaise: 30000,
        alreadyRefundedWalletPaise: 0,
      }),
    ).toThrow('INVALID_REFUND_AMOUNT');
  });

  it('calculates volumetric weight and applies export dunnage multiplier', () => {
    const domestic = calculateBillableWeightGrams({
      deadWeightGrams: 600,
      lengthCm: 20,
      widthCm: 15,
      heightCm: 15, // 4500 / 5000 = 900g > 600g
    });
    expect(domestic).toBe(900);

    const intl = calculateBillableWeightGrams({
      deadWeightGrams: 600,
      lengthCm: 20,
      widthCm: 15,
      heightCm: 15,
      isExport: true,
    });
    expect(intl).toBe(Math.ceil(900 * 1.18));
  });
});
