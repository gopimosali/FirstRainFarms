import { describe, expect, it } from 'vitest';
import {
  hasUnharvestedMadeToOrderItem,
  remainingMadeToOrderCapacity,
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
});
