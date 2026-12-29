import { describe, expect, it } from 'vitest';
import {
  resolveMultiVendorDeliveryPlan,
  resolveMultiVendorDispatchPlan,
} from '@/lib/admin/order-ops';

describe('resolveMultiVendorDispatchPlan', () => {
  const twoVendors = [
    {
      id: 'vo-1',
      subOrderNumber: 'FRF-2026-000500-V1',
      fulfillmentStatus: 'UNFULFILLED',
      fulfillmentMode: 'VENDOR_DIRECT',
    },
    {
      id: 'vo-2',
      subOrderNumber: 'FRF-2026-000500-V2',
      fulfillmentStatus: 'READY_TO_SHIP',
      fulfillmentMode: 'HUB_CONSOLIDATED',
    },
  ];

  it('consolidates all unshipped sub-orders into one HUB shipment with vendorOrderId=null and isPartial=false', () => {
    const plan = resolveMultiVendorDispatchPlan(twoVendors, null);
    expect(plan.targetVos.map((v) => v.id)).toEqual(['vo-1', 'vo-2']);
    expect(plan.shipmentVendorOrderId).toBeNull();
    expect(plan.originType).toBe('HUB');
    expect(plan.nextParentFulfillmentStatus).toBe('SHIPPED');
    expect(plan.isPartial).toBe(false);
  });

  it('supports partial per-vendor dispatch first, then transitions parent to SHIPPED on the last sub-order', () => {
    const first = resolveMultiVendorDispatchPlan(twoVendors, 'vo-1');
    expect(first.targetVos.map((v) => v.id)).toEqual(['vo-1']);
    expect(first.shipmentVendorOrderId).toBe('vo-1');
    expect(first.originType).toBe('VENDOR');
    expect(first.nextParentFulfillmentStatus).toBe('PARTIALLY_SHIPPED');
    expect(first.isPartial).toBe(true);

    const afterFirst = [
      { ...twoVendors[0]!, fulfillmentStatus: 'SHIPPED' },
      twoVendors[1]!,
    ];
    const second = resolveMultiVendorDispatchPlan(afterFirst, null);
    expect(second.targetVos.map((v) => v.id)).toEqual(['vo-2']);
    expect(second.shipmentVendorOrderId).toBe('vo-2');
    expect(second.originType).toBe('HUB');
    expect(second.nextParentFulfillmentStatus).toBe('SHIPPED');
    expect(second.isPartial).toBe(true);
  });

  it('sets vendorOrderId to the single sub-order with isPartial=false for single-vendor orders', () => {
    const plan = resolveMultiVendorDispatchPlan([twoVendors[1]!], null);
    expect(plan.shipmentVendorOrderId).toBe('vo-2');
    expect(plan.isPartial).toBe(false);
    expect(plan.nextParentFulfillmentStatus).toBe('SHIPPED');
  });

  it('rejects foreign or already-shipped vendor_order_id', () => {
    expect(() => resolveMultiVendorDispatchPlan(twoVendors, 'vo-other')).toThrow(
      /VENDOR_ORDER_NOT_FOUND/,
    );
    expect(() =>
      resolveMultiVendorDispatchPlan(
        [{ ...twoVendors[0]!, fulfillmentStatus: 'SHIPPED' }, twoVendors[1]!],
        'vo-1',
      ),
    ).toThrow(/INVALID_FULFILLMENT_STATUS/);
  });
});

describe('resolveMultiVendorDeliveryPlan', () => {
  const twoShipped = [
    { id: 'vo-1', subOrderNumber: 'FRF-2026-000501-V1', fulfillmentStatus: 'SHIPPED' },
    { id: 'vo-2', subOrderNumber: 'FRF-2026-000501-V2', fulfillmentStatus: 'SHIPPED' },
  ];

  it('marks all sub-orders delivered in one step when vendor_order_id is omitted', () => {
    const plan = resolveMultiVendorDeliveryPlan(twoShipped, null);
    expect(plan.targetVos.map((v) => v.id)).toEqual(['vo-1', 'vo-2']);
    expect(plan.allDelivered).toBe(true);
    expect(plan.nextParentFulfillmentStatus).toBe('DELIVERED');
    expect(plan.outboxVendorOrderId).toBeNull();
  });

  it('keeps parent PARTIALLY_SHIPPED on first sub-order delivery and marks DELIVERED on last', () => {
    const first = resolveMultiVendorDeliveryPlan(twoShipped, 'vo-1');
    expect(first.allDelivered).toBe(false);
    expect(first.nextParentFulfillmentStatus).toBe('PARTIALLY_SHIPPED');
    expect(first.outboxVendorOrderId).toBe('vo-1');

    const second = resolveMultiVendorDeliveryPlan(
      [{ ...twoShipped[0]!, fulfillmentStatus: 'DELIVERED' }, twoShipped[1]!],
      'vo-2',
    );
    expect(second.allDelivered).toBe(true);
    expect(second.nextParentFulfillmentStatus).toBe('DELIVERED');
    expect(second.outboxVendorOrderId).toBe('vo-2');
  });

  it('rejects already-delivered sub-orders', () => {
    expect(() =>
      resolveMultiVendorDeliveryPlan(
        [{ ...twoShipped[0]!, fulfillmentStatus: 'DELIVERED' }, twoShipped[1]!],
        'vo-1',
      ),
    ).toThrow(/INVALID_FULFILLMENT_STATUS/);
  });

  it('never marks unshipped sub-orders delivered when delivering a PARTIALLY_SHIPPED multi-vendor order', () => {
    const partial = [
      { id: 'vo-1', subOrderNumber: 'FRF-2026-000502-V1', fulfillmentStatus: 'SHIPPED' },
      { id: 'vo-2', subOrderNumber: 'FRF-2026-000502-V2', fulfillmentStatus: 'UNFULFILLED' },
    ];

    // Omitting vendor_order_id delivers ONLY the already-shipped sub-order (vo-1)
    const plan = resolveMultiVendorDeliveryPlan(partial, null);
    expect(plan.targetVos.map((v) => v.id)).toEqual(['vo-1']);
    expect(plan.allDelivered).toBe(false);
    expect(plan.nextParentFulfillmentStatus).toBe('PARTIALLY_SHIPPED');
    expect(plan.outboxVendorOrderId).toBe('vo-1');

    // Explicitly targeting the unshipped sub-order is rejected
    expect(() => resolveMultiVendorDeliveryPlan(partial, 'vo-2')).toThrow(
      /Dispatch sub-order FRF-2026-000502-V2 before marking it delivered/,
    );
  });

  it('completes parent order cleanly when another sub-order is RTO and the remaining sub-order is delivered', () => {
    const withRto = [
      { id: 'vo-1', subOrderNumber: 'FRF-2026-000503-V1', fulfillmentStatus: 'RTO' },
      { id: 'vo-2', subOrderNumber: 'FRF-2026-000503-V2', fulfillmentStatus: 'SHIPPED' },
    ];

    const plan = resolveMultiVendorDeliveryPlan(withRto, 'vo-2');
    expect(plan.allDelivered).toBe(true);
    expect(plan.nextParentFulfillmentStatus).toBe('DELIVERED');
  });

  it('handles 3-vendor 2-of-3 hub-consolidated remaining dispatch cleanly', () => {
    const threeVendors = [
      {
        id: 'vo-1',
        subOrderNumber: 'FRF-2026-000504-V1',
        fulfillmentStatus: 'SHIPPED',
        fulfillmentMode: 'VENDOR_DIRECT',
      },
      {
        id: 'vo-2',
        subOrderNumber: 'FRF-2026-000504-V2',
        fulfillmentStatus: 'READY_TO_SHIP',
        fulfillmentMode: 'HUB_CONSOLIDATED',
      },
      {
        id: 'vo-3',
        subOrderNumber: 'FRF-2026-000504-V3',
        fulfillmentStatus: 'UNFULFILLED',
        fulfillmentMode: 'HUB_CONSOLIDATED',
      },
    ];

    const plan = resolveMultiVendorDispatchPlan(threeVendors, null);
    expect(plan.targetVos.map((v) => v.id)).toEqual(['vo-2', 'vo-3']);
    expect(plan.shipmentVendorOrderId).toBeNull();
    expect(plan.isPartial).toBe(true);
    expect(plan.nextParentFulfillmentStatus).toBe('SHIPPED');
  });
});
