/**
 * Pure integer-paise financial, Indian GST, proportional discount,
 * refund waterfall, and volumetric shipping weight calculations.
 * NEVER uses floating-point currency math.
 */

export interface LineGstResult {
  taxableValuePaise: number;
  gstAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
}

export function calculateLineGst(input: {
  lineTotalPaise: number;
  gstRateBps: number;
  originState: string;
  destinationState: string;
  isExport: boolean;
}): LineGstResult {
  const { lineTotalPaise, gstRateBps, originState, destinationState, isExport } = input;
  if (!Number.isInteger(lineTotalPaise) || lineTotalPaise < 0) {
    throw new Error('lineTotalPaise must be a non-negative integer');
  }

  // Zero-Rated Exports under LUT attract 0% GST
  if (isExport || gstRateBps === 0) {
    return {
      taxableValuePaise: lineTotalPaise,
      gstAmountPaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      lineTotalPaise,
    };
  }

  const taxableValuePaise = Math.round((lineTotalPaise * 10000) / (10000 + gstRateBps));
  const gstAmountPaise = lineTotalPaise - taxableValuePaise;

  const isIntraState =
    originState.trim().toLowerCase() === destinationState.trim().toLowerCase();

  if (isIntraState) {
    // Exact integer odd-paisa split: cgst + sgst === gstAmountPaise always
    const cgstPaise = Math.floor(gstAmountPaise / 2);
    const sgstPaise = gstAmountPaise - cgstPaise;
    return {
      taxableValuePaise,
      gstAmountPaise,
      cgstPaise,
      sgstPaise,
      igstPaise: 0,
      lineTotalPaise,
    };
  }

  return {
    taxableValuePaise,
    gstAmountPaise,
    cgstPaise: 0,
    sgstPaise: 0,
    igstPaise: gstAmountPaise,
    lineTotalPaise,
  };
}

/**
 * Indian GST Composite Supply Rule for shipping fees:
 * - Zero-rated (0 bps) for international LUT exports.
 * - Domestic: highest GST rate among items in the shipment (or 1800 bps if empty/standalone).
 */
export function calculateShippingGst(input: {
  shippingFeePaise: number;
  itemGstRatesBps: number[];
  isExport: boolean;
}): { shippingGstRateBps: number; shippingTaxPaise: number } {
  if (input.isExport || input.shippingFeePaise === 0) {
    return { shippingGstRateBps: 0, shippingTaxPaise: 0 };
  }
  const shippingGstRateBps =
    input.itemGstRatesBps.length > 0 ? Math.max(...input.itemGstRatesBps) : 1800;
  if (shippingGstRateBps === 0) {
    return { shippingGstRateBps: 0, shippingTaxPaise: 0 };
  }
  const taxable = Math.round((input.shippingFeePaise * 10000) / (10000 + shippingGstRateBps));
  return {
    shippingGstRateBps,
    shippingTaxPaise: input.shippingFeePaise - taxable,
  };
}

/**
 * Allocates a cart-level discount proportionally across line items in integer paise.
 * Assigns any 1-paisa rounding remainder to the largest line item so totals match to the exact paisa.
 */
export function allocateProportionalDiscount(
  lineSubtotalsPaise: number[],
  totalDiscountPaise: number,
): number[] {
  if (lineSubtotalsPaise.length === 0 || totalDiscountPaise <= 0) {
    return lineSubtotalsPaise.map(() => 0);
  }
  const cartSubtotal = lineSubtotalsPaise.reduce((sum, v) => sum + v, 0);
  if (cartSubtotal <= 0) return lineSubtotalsPaise.map(() => 0);

  const cappedDiscount = Math.min(totalDiscountPaise, cartSubtotal);
  const allocations = lineSubtotalsPaise.map((sub) =>
    Math.floor((sub * cappedDiscount) / cartSubtotal),
  );

  let remainder = cappedDiscount - allocations.reduce((sum, v) => sum + v, 0);
  if (remainder > 0) {
    // Assign remainder to the largest line item (first index on tie)
    let largestIdx = 0;
    for (let i = 1; i < lineSubtotalsPaise.length; i++) {
      if ((lineSubtotalsPaise[i] ?? 0) > (lineSubtotalsPaise[largestIdx] ?? 0)) {
        largestIdx = i;
      }
    }
    allocations[largestIdx] = (allocations[largestIdx] ?? 0) + remainder;
    remainder = 0;
  }

  return allocations;
}

/**
 * Deterministic Refund Waterfall:
 * Refunds captured Razorpay balance first, then credits any remainder to First Rain Wallet.
 */
export function calculateRefundWaterfall(input: {
  requestedRefundPaise: number;
  capturedRazorpayPaise: number;
  alreadyRefundedRazorpayPaise: number;
  walletUsedPaise: number;
  alreadyRefundedWalletPaise: number;
}): { razorpayRefundPaise: number; walletRefundPaise: number } {
  const remainingRazorpay = Math.max(
    0,
    input.capturedRazorpayPaise - input.alreadyRefundedRazorpayPaise,
  );
  const remainingWallet = Math.max(0, input.walletUsedPaise - input.alreadyRefundedWalletPaise);
  const maxRefundable = remainingRazorpay + remainingWallet;

  if (input.requestedRefundPaise <= 0 || input.requestedRefundPaise > maxRefundable) {
    throw new Error(`INVALID_REFUND_AMOUNT:max=${maxRefundable}`);
  }

  const razorpayRefundPaise = Math.min(input.requestedRefundPaise, remainingRazorpay);
  const walletRefundPaise = input.requestedRefundPaise - razorpayRefundPaise;

  return { razorpayRefundPaise, walletRefundPaise };
}

/**
 * Computes billable weight in grams: max(deadWeight, volumetricWeight).
 * Applies an outer-carton dunnage multiplier (default 1.18 = +18%) for international export cartons.
 */
export function calculateBillableWeightGrams(input: {
  deadWeightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  isExport?: boolean;
  exportDunnageMultiplier?: number;
}): number {
  const rawVolumetricGrams = Math.ceil(((input.lengthCm * input.widthCm * input.heightCm) / 5000) * 1000);
  const baseBillable = Math.max(input.deadWeightGrams, rawVolumetricGrams);
  if (!input.isExport) return baseBillable;
  const multiplier = input.exportDunnageMultiplier ?? 1.18;
  return Math.ceil(baseBillable * multiplier);
}

export function formatInrFromPaise(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(rupees);
}
