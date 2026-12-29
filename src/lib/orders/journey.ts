export type OrderJourneyStepState = 'done' | 'in_progress' | 'upcoming';

/**
 * Computes the customer-facing state of each step in the 4-step Harvest-to-Home
 * order journey (`0: Order Confirmed`, `1: Freshly Packed`, `2: Dispatched`, `3: Delivered`).
 *
 * Guarantees that once `fulfillmentStatus === 'DELIVERED'`, ALL 4 steps — including
 * the final "Delivered" step — report `'done'` (never `'in_progress'`).
 */
export function getOrderJourneyStepState(
  fulfillmentStatus: string,
  stepIndex: number,
): OrderJourneyStepState {
  switch (fulfillmentStatus) {
    case 'DELIVERED':
      return 'done';
    case 'SHIPPED':
    case 'PARTIALLY_SHIPPED':
      if (stepIndex <= 1) return 'done';
      if (stepIndex === 2) return 'in_progress';
      return 'upcoming';
    case 'UNFULFILLED':
    case 'PACKING':
    case 'READY_TO_SHIP':
    case 'BATCHED_FOR_EXPORT':
      if (stepIndex === 0) return 'done';
      if (stepIndex === 1) return 'in_progress';
      return 'upcoming';
    default:
      return stepIndex === 0 ? 'done' : 'upcoming';
  }
}

export function getOrderJourneyStepLabel(state: OrderJourneyStepState): string {
  switch (state) {
    case 'done':
      return 'Done';
    case 'in_progress':
      return 'In Progress';
    case 'upcoming':
      return 'Upcoming';
  }
}
