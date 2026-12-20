import { describe, expect, it } from 'vitest';
import { allocateFefoBatches, type CandidateBatch } from './fefo';

describe('FEFO Multi-Batch Inventory Allocator', () => {
  const sampleBatches: CandidateBatch[] = [
    {
      id: 'b-999',
      batchCode: 'FRF-GHE-2611A',
      harvestDate: '2026-11-01',
      expiryDate: '2027-01-10', // 21 days from 2026-12-20 (valid domestic 15d, skipped intl 75d!)
      available: 2,
      status: 'ACTIVE',
    },
    {
      id: 'b-100',
      batchCode: 'FRF-GHE-2612B',
      harvestDate: '2026-12-01',
      expiryDate: '2027-06-01', // 163 days from 2026-12-20
      available: 10,
      status: 'ACTIVE',
    },
    {
      id: 'b-050',
      batchCode: 'FRF-GHE-2610X',
      harvestDate: '2026-10-01',
      expiryDate: '2026-12-25', // Only 5 days left -> excluded even domestically
      available: 5,
      status: 'ACTIVE',
    },
  ];

  it('splits a domestic cart line across multiple FEFO batches and sorts output by batchId ASC', () => {
    const result = allocateFefoBatches({
      batches: sampleBatches,
      requestedQuantity: 4,
      minShippableDays: 15,
      todayIso: '2026-12-20',
    });

    // Should take 2 from b-999 (earliest valid expiry) and 2 from b-100, returned sorted by batchId ASC
    expect(result).toHaveLength(2);
    expect(result[0]?.batchId).toBe('b-100');
    expect(result[0]?.quantity).toBe(2);
    expect(result[1]?.batchId).toBe('b-999');
    expect(result[1]?.quantity).toBe(2);
  });

  it('excludes near-expiry domestic-ok batches when minShippableDaysIntl is 75', () => {
    const result = allocateFefoBatches({
      batches: sampleBatches,
      requestedQuantity: 4,
      minShippableDays: 75,
      todayIso: '2026-12-20',
    });

    expect(result).toHaveLength(1);
    expect(result[0]?.batchId).toBe('b-100');
    expect(result[0]?.quantity).toBe(4);
  });

  it('throws OUT_OF_STOCK when combined eligible FEFO stock is insufficient', () => {
    expect(() =>
      allocateFefoBatches({
        batches: sampleBatches,
        requestedQuantity: 15,
        minShippableDays: 15,
        todayIso: '2026-12-20',
      }),
    ).toThrow('OUT_OF_STOCK');
  });
});
