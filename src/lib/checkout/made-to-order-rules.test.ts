import { describe, expect, it } from 'vitest';
import {
  hasUnharvestedMadeToOrderItem,
  remainingMadeToOrderCapacity,
  suggestHarvestBatchCode,
} from './made-to-order-rules';

describe('made-to-order fulfillment rules', () => {
  it('blocks dispatch only while a made-to-order line lacks its real batch', () => {
    expect(
      hasUnharvestedMadeToOrderItem([
        { isMadeToOrder: true, batchId: null },
        { isMadeToOrder: false, batchId: null },
      ]),
    ).toBe(true);
    expect(
      hasUnharvestedMadeToOrderItem([{ isMadeToOrder: true, batchId: 'batch-1' }]),
    ).toBe(false);
  });

  it('subtracts both pending holds and committed orders from open capacity', () => {
    expect(remainingMadeToOrderCapacity({ capacity: 10, reserved: 2, committed: 5 })).toBe(3);
    expect(remainingMadeToOrderCapacity({ capacity: 10, reserved: 2, committed: 8 })).toBe(0);
    expect(remainingMadeToOrderCapacity({ capacity: 10, reserved: 9, committed: 4 })).toBe(0);
  });

  it('builds clean readable harvest batch codes without duplicating FRF-', () => {
    expect(
      suggestHarvestBatchCode({
        sku: 'FRF-AMBA-DRUM-500G',
        harvestDateIso: '2026-12-25',
        orderNumber: 'FRF-2026-000002',
      }),
    ).toBe('FRF-AMBA-DRUM-261225-002');

    expect(
      suggestHarvestBatchCode({
        sku: 'GHEE-500ML',
        harvestDateIso: '2026-12-25',
        orderNumber: 'FRF-2026-000042',
        itemIndex: 1,
      }),
    ).toBe('FRF-GHEE-261225-042-2');
  });
});
