/**
 * Pure integer-paise financial, Indian GST (2-digit state codes), proportional discount,
 * refund waterfall, and volumetric shipping weight calculations.
 * NEVER uses floating-point currency math.
 */

export const GST_STATE_CODES: Record<string, string> = {
  '01': '01', 'jammu and kashmir': '01', jk: '01',
  '02': '02', 'himachal pradesh': '02', hp: '02',
  '03': '03', punjab: '03', pb: '03',
  '04': '04', chandigarh: '04', ch: '04',
  '05': '05', uttarakhand: '05', uk: '05',
  '06': '06', haryana: '06', hr: '06',
  '07': '07', delhi: '07', dl: '07', 'new delhi': '07',
  '08': '08', rajasthan: '08', rj: '08',
  '09': '09', 'uttar pradesh': '09', up: '09',
  '10': '10', bihar: '10', br: '10',
  '11': '11', sikkim: '11', sk: '11',
  '12': '12', 'arunachal pradesh': '12', ar: '12',
  '13': '13', nagaland: '13', nl: '13',
  '14': '14', manipur: '14', mn: '14',
  '15': '15', mizoram: '15', mz: '15',
  '16': '16', tripura: '16', tr: '16',
  '17': '17', meghalaya: '17', ml: '17',
  '18': '18', assam: '18', as: '18',
  '19': '19', 'west bengal': '19', wb: '19',
  '20': '20', jharkhand: '20', jh: '20',
  '21': '21', odisha: '21', orissa: '21', od: '21',
  '22': '22', chhattisgarh: '22', cg: '22',
  '23': '23', 'madhya pradesh': '23', mp: '23',
  '24': '24', gujarat: '24', gj: '24',
  '26': '26', 'dadra and nagar haveli and daman and diu': '26', dn: '26',
  '27': '27', maharashtra: '27', mh: '27',
  '29': '29', karnataka: '29', ka: '29',
  '30': '30', goa: '30', ga: '30',
  '31': '31', lakshadweep: '31', ld: '31',
  '32': '32', kerala: '32', kl: '32',
  '33': '33', 'tamil nadu': '33', tn: '33',
  '34': '34', puducherry: '34', pondicherry: '34', py: '34',
  '35': '35', 'andaman and nicobar islands': '35', an: '35',
  '36': '36', telangana: '36', ts: '36', tg: '36',
  '37': '37', 'andhra pradesh': '37', ap: '37',
  '38': '38', ladakh: '38', la: '38',
};

/**
 * Normalizes a state name, abbreviation ("AP", "TS", "KA"), or 2-digit GST code ("37", "36")
 * into its canonical 2-digit Indian GST state code (F9).
 */
export function resolveGstStateCode(stateOrCode: string): string | null {
  const key = stateOrCode.trim().toLowerCase().replace(/\s+/g, ' ');
  return GST_STATE_CODES[key] ?? null;
}

function assertNonNegativeInt(value: number, name: string) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
}

export interface LineGstResult {
  taxableValuePaise: number;
  gstAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
  originStateCode: string | null;
  destinationStateCode: string | null;
}

export function calculateLineGst(input: {
  lineTotalPaise: number;
  gstRateBps: number;
  originState: string;
  destinationState: string;
  isExport: boolean;
}): LineGstResult {
  const { lineTotalPaise, gstRateBps, originState, destinationState, isExport } = input;
  assertNonNegativeInt(lineTotalPaise, 'lineTotalPaise');
  assertNonNegativeInt(gstRateBps, 'gstRateBps');

  const originStateCode = resolveGstStateCode(originState);
  const destinationStateCode = isExport ? null : resolveGstStateCode(destinationState);

  // Zero-Rated Exports under LUT attract 0% GST
  if (isExport || gstRateBps === 0) {
    return {
      taxableValuePaise: lineTotalPaise,
      gstAmountPaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      lineTotalPaise,
      originStateCode,
      destinationStateCode,
    };
  }

  if (!originStateCode || !destinationStateCode) {
    throw new Error(
      `UNRECOGNIZED_GST_STATE: origin="${originState}" destination="${destinationState}"`,
    );
  }

  const taxableValuePaise = Math.round((lineTotalPaise * 10000) / (10000 + gstRateBps));
  const gstAmountPaise = lineTotalPaise - taxableValuePaise;
  const isIntraState = originStateCode === destinationStateCode;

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
      originStateCode,
      destinationStateCode,
    };
  }

  return {
    taxableValuePaise,
    gstAmountPaise,
    cgstPaise: 0,
    sgstPaise: 0,
    igstPaise: gstAmountPaise,
    lineTotalPaise,
    originStateCode,
    destinationStateCode,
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
  assertNonNegativeInt(input.shippingFeePaise, 'shippingFeePaise');
  for (const r of input.itemGstRatesBps) assertNonNegativeInt(r, 'itemGstRateBps');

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

export interface ShippingGstBreakdown {
  shippingFeePaise: number;
  shippingGstRateBps: number;
  taxableValuePaise: number;
  gstAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
}

/**
 * Splits a GST-inclusive shipping fee into exact integer-paise taxable value and
 * CGST/SGST (intra-state) or IGST (inter-state), or 0% GST for zero-rated LUT exports.
 * Guarantees: taxableValuePaise + cgstPaise + sgstPaise + igstPaise === shippingFeePaise.
 */
export function calculateShippingGstBreakdown(input: {
  shippingFeePaise: number;
  shippingGstRateBps: number;
  shippingTaxPaise?: number;
  originState: string;
  destinationState: string;
  isExport: boolean;
}): ShippingGstBreakdown {
  const { shippingFeePaise, shippingGstRateBps, originState, destinationState, isExport } = input;
  assertNonNegativeInt(shippingFeePaise, 'shippingFeePaise');
  assertNonNegativeInt(shippingGstRateBps, 'shippingGstRateBps');

  if (isExport || shippingFeePaise === 0 || shippingGstRateBps === 0) {
    return {
      shippingFeePaise,
      shippingGstRateBps: isExport ? 0 : shippingGstRateBps,
      taxableValuePaise: shippingFeePaise,
      gstAmountPaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
    };
  }

  let gstAmountPaise: number;
  if (input.shippingTaxPaise !== undefined) {
    assertNonNegativeInt(input.shippingTaxPaise, 'shippingTaxPaise');
    gstAmountPaise = Math.min(input.shippingTaxPaise, shippingFeePaise);
  } else {
    const taxable = Math.round((shippingFeePaise * 10000) / (10000 + shippingGstRateBps));
    gstAmountPaise = shippingFeePaise - taxable;
  }

  const taxableValuePaise = shippingFeePaise - gstAmountPaise;
  const originStateCode = resolveGstStateCode(originState);
  const destinationStateCode = resolveGstStateCode(destinationState);
  const isIntraState = Boolean(
    originStateCode && destinationStateCode && originStateCode === destinationStateCode,
  );

  if (isIntraState) {
    const cgstPaise = Math.floor(gstAmountPaise / 2);
    const sgstPaise = gstAmountPaise - cgstPaise;
    return {
      shippingFeePaise,
      shippingGstRateBps,
      taxableValuePaise,
      gstAmountPaise,
      cgstPaise,
      sgstPaise,
      igstPaise: 0,
    };
  }

  return {
    shippingFeePaise,
    shippingGstRateBps,
    taxableValuePaise,
    gstAmountPaise,
    cgstPaise: 0,
    sgstPaise: 0,
    igstPaise: gstAmountPaise,
  };
}

/**
 * Computes statutory invoice tax totals combining all line items AND shipping (composite supply).
 */
export function calculateInvoiceTaxTotals(input: {
  items: Array<{
    taxableValuePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
  }>;
  shippingFeePaise: number;
  shippingGstRateBps: number;
  shippingTaxPaise?: number;
  originState: string;
  destinationState: string;
  isExport: boolean;
}): {
  taxableTotalPaise: number;
  cgstTotalPaise: number;
  sgstTotalPaise: number;
  igstTotalPaise: number;
  shipping: ShippingGstBreakdown;
} {
  const shipping = calculateShippingGstBreakdown({
    shippingFeePaise: input.shippingFeePaise,
    shippingGstRateBps: input.shippingGstRateBps,
    shippingTaxPaise: input.shippingTaxPaise,
    originState: input.originState,
    destinationState: input.destinationState,
    isExport: input.isExport,
  });

  const itemTaxable = input.items.reduce((s, i) => s + i.taxableValuePaise, 0);
  const itemCgst = input.items.reduce((s, i) => s + i.cgstPaise, 0);
  const itemSgst = input.items.reduce((s, i) => s + i.sgstPaise, 0);
  const itemIgst = input.items.reduce((s, i) => s + i.igstPaise, 0);

  return {
    taxableTotalPaise: itemTaxable + shipping.taxableValuePaise,
    cgstTotalPaise: itemCgst + shipping.cgstPaise,
    sgstTotalPaise: itemSgst + shipping.sgstPaise,
    igstTotalPaise: itemIgst + shipping.igstPaise,
    shipping,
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
  assertNonNegativeInt(totalDiscountPaise, 'totalDiscountPaise');
  for (const sub of lineSubtotalsPaise) assertNonNegativeInt(sub, 'lineSubtotalPaise');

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
 * Deterministic Refund Waterfall (F10 validated):
 * Refunds captured Razorpay balance first, then credits any remainder to First Rain Wallet.
 */
export function calculateRefundWaterfall(input: {
  requestedRefundPaise: number;
  capturedRazorpayPaise: number;
  alreadyRefundedRazorpayPaise: number;
  walletUsedPaise: number;
  alreadyRefundedWalletPaise: number;
}): { razorpayRefundPaise: number; walletRefundPaise: number } {
  assertNonNegativeInt(input.requestedRefundPaise, 'requestedRefundPaise');
  assertNonNegativeInt(input.capturedRazorpayPaise, 'capturedRazorpayPaise');
  assertNonNegativeInt(input.alreadyRefundedRazorpayPaise, 'alreadyRefundedRazorpayPaise');
  assertNonNegativeInt(input.walletUsedPaise, 'walletUsedPaise');
  assertNonNegativeInt(input.alreadyRefundedWalletPaise, 'alreadyRefundedWalletPaise');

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
 * Computes billable weight in grams (F10 validated): max(deadWeight, volumetricWeight).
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
  assertNonNegativeInt(input.deadWeightGrams, 'deadWeightGrams');
  if (
    !Number.isFinite(input.lengthCm) ||
    !Number.isFinite(input.widthCm) ||
    !Number.isFinite(input.heightCm) ||
    input.lengthCm <= 0 ||
    input.widthCm <= 0 ||
    input.heightCm <= 0 ||
    input.deadWeightGrams <= 0
  ) {
    throw new Error('INVALID_PARCEL_DIMENSIONS_OR_WEIGHT');
  }
  const rawVolumetricGrams = Math.ceil(((input.lengthCm * input.widthCm * input.heightCm) / 5000) * 1000);
  const baseBillable = Math.max(input.deadWeightGrams, rawVolumetricGrams);
  if (!input.isExport) return baseBillable;
  const multiplier = input.exportDunnageMultiplier ?? 1.18;
  if (!Number.isFinite(multiplier) || multiplier < 1 || multiplier > 3) {
    throw new Error('INVALID_DUNNAGE_MULTIPLIER');
  }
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
