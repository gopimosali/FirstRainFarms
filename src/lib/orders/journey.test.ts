import { describe, expect, it } from 'vitest';
import { getOrderJourneyStepLabel, getOrderJourneyStepState } from './journey';

describe('getOrderJourneyStepState', () => {
  it('marks all 4 steps including Delivered as done when fulfillment is DELIVERED', () => {
    const states = [0, 1, 2, 3].map((idx) => getOrderJourneyStepState('DELIVERED', idx));
    expect(states).toEqual(['done', 'done', 'done', 'done']);
    expect(states.map(getOrderJourneyStepLabel)).toEqual(['Done', 'Done', 'Done', 'Done']);
  });

  it('marks Order Confirmed done and Freshly Packed in progress for UNFULFILLED / PACKING / READY_TO_SHIP', () => {
    for (const status of ['UNFULFILLED', 'PACKING', 'READY_TO_SHIP', 'BATCHED_FOR_EXPORT']) {
      const states = [0, 1, 2, 3].map((idx) => getOrderJourneyStepState(status, idx));
      expect(states).toEqual(['done', 'in_progress', 'upcoming', 'upcoming']);
    }
  });

  it('marks Dispatched in progress and Delivered upcoming when SHIPPED or PARTIALLY_SHIPPED', () => {
    for (const status of ['SHIPPED', 'PARTIALLY_SHIPPED']) {
      const states = [0, 1, 2, 3].map((idx) => getOrderJourneyStepState(status, idx));
      expect(states).toEqual(['done', 'done', 'in_progress', 'upcoming']);
    }
  });
});
