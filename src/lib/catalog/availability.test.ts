import { describe, expect, it } from 'vitest';
import {
  ADD_TO_CART_LABEL,
  ADDED_TO_CART_LABEL,
  OUT_OF_STOCK_LABEL,
  formatCompactVariantLabel,
  getDefaultStorefrontVariant,
  getVariantAvailableQty,
  isVariantOutOfStock,
} from './availability';
import type { StorefrontVariant } from './types';

function makeVariant(overrides: Partial<StorefrontVariant> = {}): StorefrontVariant {
  return {
    id: 'var-1',
    sku: 'FRF-AMBA-DRUMST-500G',
    label: '500g',
    packagingType: 'POUCH',
    imageUrl: null,
    isTrialSize: false,
    mrpPaise: 10000,
    salePricePaise: 5500,
    hsnCode: '07099990',
    gstRateBps: 0,
    netWeightGrams: 500,
    grossWeightGrams: 540,
    shippingProfileCode: 'LOCAL_FRESH',
    isMadeToOrder: false,
    madeToOrderAvailable: 0,
    madeToOrderDispatchDays: 1,
    batches: [],
    ...overrides,
  };
}

describe('catalog variant availability helpers', () => {
  it('computes available quantity for batch-tracked and made-to-order variants', () => {
    const batchVariant = makeVariant({
      batches: [
        {
          id: 'b1',
          batchCode: 'B1',
          harvestDate: '2026-12-01',
          packedDate: '2026-12-02',
          expiryDate: '2027-06-01',
          labReportUrl: null,
          available: 4,
          status: 'ACTIVE',
        },
        {
          id: 'b2',
          batchCode: 'B2',
          harvestDate: '2026-12-05',
          packedDate: '2026-12-06',
          expiryDate: '2027-07-01',
          labReportUrl: null,
          available: 6,
          status: 'ACTIVE',
        },
      ],
    });
    expect(getVariantAvailableQty(batchVariant)).toBe(10);
    expect(isVariantOutOfStock(batchVariant)).toBe(false);

    const pausedMto = makeVariant({ isMadeToOrder: true, madeToOrderAvailable: 0 });
    expect(getVariantAvailableQty(pausedMto)).toBe(0);
    expect(isVariantOutOfStock(pausedMto)).toBe(true);
    expect(isVariantOutOfStock(pausedMto, true)).toBe(false);

    const activeMto = makeVariant({ isMadeToOrder: true, madeToOrderAvailable: 12 });
    expect(getVariantAvailableQty(activeMto)).toBe(12);
    expect(isVariantOutOfStock(activeMto)).toBe(false);
  });

  it('selects preferred SKU when provided, otherwise first in-stock variant, else first variant', () => {
    const v500 = makeVariant({
      id: 'v-500',
      sku: 'FRF-AMBA-DRUMST-500G',
      label: '500g',
      isMadeToOrder: true,
      madeToOrderAvailable: 0,
    });
    const v250 = makeVariant({
      id: 'v-250',
      sku: 'FRF-AMBA-DRUMST-250G',
      label: '250g',
      isMadeToOrder: true,
      madeToOrderAvailable: 8,
    });
    const v1kg = makeVariant({
      id: 'v-1kg',
      sku: 'FRF-AMBA-DRUMST-1KG',
      label: '1kg',
      isMadeToOrder: true,
      madeToOrderAvailable: 0,
    });

    expect(getDefaultStorefrontVariant([v500, v250, v1kg])?.id).toBe('v-250');
    expect(getDefaultStorefrontVariant([v500, v250, v1kg], 'FRF-AMBA-DRUMST-500G')?.id).toBe(
      'v-500',
    );
    expect(getDefaultStorefrontVariant([v500, v1kg])?.id).toBe('v-500');
  });

  it('keeps standard storefront CTA and stock labels consistent', () => {
    expect(ADD_TO_CART_LABEL).toBe('Add to Cart');
    expect(ADDED_TO_CART_LABEL).toBe('Added to Cart');
    expect(OUT_OF_STOCK_LABEL).toBe('Out of Stock');
    expect(formatCompactVariantLabel('500 g Pouch')).toBe('500g');
    expect(formatCompactVariantLabel('500 g Kraft Pouch')).toBe('500g');
    expect(formatCompactVariantLabel('250 g Family Pack')).toBe('250g');
    expect(formatCompactVariantLabel('3 kg Box')).toBe('3kg');
    expect(formatCompactVariantLabel('500ml Glass Jar (Leak-Proof)')).toBe('500ml');
    expect(formatCompactVariantLabel('1 L Bottle')).toBe('1L');
    expect(formatCompactVariantLabel('1kg Export Food-Grade Tin')).toBe('1kg');
    expect(formatCompactVariantLabel('500g')).toBe('500g');
    expect(formatCompactVariantLabel('Festival Gift Box')).toBe('Festival Gift Box');
  });
});
