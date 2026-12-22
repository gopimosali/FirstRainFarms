import { describe, expect, it } from 'vitest';
import { createSectionForField, validateCreatePacks, type VariantDraft } from './types';

const pack: VariantDraft = {
  label: '500 g Pack',
  sku: '',
  packagingType: 'POUCH',
  imageUrl: '',
  isTrialSize: false,
  mrpRupees: '',
  salePriceRupees: '12.01',
  hsnCode: '0910',
  gstRateBps: 500,
  netWeightGrams: '500',
  grossWeightGrams: '620',
  lengthCm: '12',
  widthCm: '12',
  heightCm: '16',
  shippingProfileId: 'shipping-profile',
  isActive: true,
  openingStock: '0',
  batchCode: '',
  harvestDate: '',
  expiryDate: '',
};

describe('Create Product pack validation', () => {
  it('uses the exact sale price as a blank MRP and generates a SKU from the current name and pack', () => {
    const result = validateCreatePacks('Turmeric', [{ ...pack, label: '1 kg Pack' }]);
    expect(result.errors).toEqual({});
    expect(result.packs).toEqual([{ sku: 'FRF-TURMER-1KGPAC', salePaise: 1201, mrpPaise: 1201, stock: 0 }]);
  });

  it('flags missing secondary prices, duplicate codes and fractional stock on the affected pack', () => {
    const { errors } = validateCreatePacks('Turmeric', [
      { ...pack, sku: 'frf-custom' },
      { ...pack, sku: 'FRF-CUSTOM', salePriceRupees: '', openingStock: '1.5' },
    ]);
    expect(Object.keys(errors)).toEqual([
      'variants.1.sku', 'variants.1.sale_price_rupees', 'variants.1.opening_stock',
    ]);
    expect(createSectionForField('variants.1.sale_price_rupees', true)).toBe('variations');
    expect(createSectionForField('variants.0.sku', false)).toBe('inventory');
  });

  it('rejects a nonblank MRP below the sale price and a price with sub-paise precision', () => {
    const { errors } = validateCreatePacks('Turmeric', [
      { ...pack, mrpRupees: '12.00' },
      { ...pack, label: '1 kg Pack', salePriceRupees: '12.001' },
    ]);
    expect(Object.keys(errors)).toEqual(['variants.0.mrp_rupees', 'variants.1.sale_price_rupees']);
  });
});
