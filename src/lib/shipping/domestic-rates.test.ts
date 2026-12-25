import { describe, expect, it } from 'vitest';
import {
  calculateDomesticDistanceShipping,
  computeEstimatedRoadKm,
  DEFAULT_DOMESTIC_SHIPPING_RULES,
  domesticShippingRulesSchema,
  selectDistanceSlab,
} from './domestic-rates';

describe('Domestic Distance-Slab Shipping Calculator (km)', () => {
  it('validates default rules and rejects invalid km ranges', () => {
    expect(domesticShippingRulesSchema.safeParse(DEFAULT_DOMESTIC_SHIPPING_RULES).success).toBe(
      true,
    );

    const invalidRange = domesticShippingRulesSchema.safeParse({
      ...DEFAULT_DOMESTIC_SHIPPING_RULES,
      manual_slabs: [
        {
          id: 'bad',
          label: 'Bad slab',
          min_km: 20,
          max_km: 10,
          fee_paise: 4900,
          free_above_paise: null,
        },
      ],
    });
    expect(invalidRange.success).toBe(false);

    // Rejects overlapping distance slabs
    const overlapping = domesticShippingRulesSchema.safeParse({
      ...DEFAULT_DOMESTIC_SHIPPING_RULES,
      manual_slabs: [
        { id: 's1', label: '0-10', min_km: 0, max_km: 10, fee_paise: 2900, free_above_paise: null },
        { id: 's2', label: '8-20', min_km: 8, max_km: 20, fee_paise: 4900, free_above_paise: null },
      ],
    });
    expect(overlapping.success).toBe(false);

    // Rejects slabs placed after an open-ended slab
    const afterOpenEnded = domesticShippingRulesSchema.safeParse({
      ...DEFAULT_DOMESTIC_SHIPPING_RULES,
      manual_slabs: [
        { id: 's1', label: '0+', min_km: 0, max_km: null, fee_paise: 2900, free_above_paise: null },
        { id: 's2', label: '10-20', min_km: 10, max_km: 20, fee_paise: 4900, free_above_paise: null },
      ],
    });
    expect(afterOpenEnded.success).toBe(false);
  });

  it('selects matching manual vs shiprocket km slabs in exact integer paise', () => {
    // 0 km (same PIN as hub 500081) -> 0-5 km manual slab (₹29, free above ₹499)
    const nearbyManual = calculateDomesticDistanceShipping({
      rules: DEFAULT_DOMESTIC_SHIPPING_RULES,
      dispatchMode: 'MANUAL',
      destinationLatLng: {
        lat: DEFAULT_DOMESTIC_SHIPPING_RULES.default_origin_lat,
        lng: DEFAULT_DOMESTIC_SHIPPING_RULES.default_origin_lng,
      },
      subtotalPaise: 35000,
      fallbackBaseFeePaise: 4900,
    });
    expect(nearbyManual.distanceKm).toBe(0);
    expect(nearbyManual.shippingFeePaise).toBe(2900);
    expect(nearbyManual.freeAbovePaise).toBe(49900);
    expect(nearbyManual.carrierLabel).toBe('Farmer / Local Delivery');

    // Above slab free threshold -> ₹0
    const nearbyFree = calculateDomesticDistanceShipping({
      rules: DEFAULT_DOMESTIC_SHIPPING_RULES,
      dispatchMode: 'MANUAL',
      destinationLatLng: {
        lat: DEFAULT_DOMESTIC_SHIPPING_RULES.default_origin_lat,
        lng: DEFAULT_DOMESTIC_SHIPPING_RULES.default_origin_lng,
      },
      subtotalPaise: 50000,
      fallbackBaseFeePaise: 4900,
    });
    expect(nearbyFree.shippingFeePaise).toBe(0);

    // ~700+ km (Hyderabad -> Mumbai) on Shiprocket -> 500+ km slab (₹99, free above ₹1,299)
    const panIndiaSr = calculateDomesticDistanceShipping({
      rules: DEFAULT_DOMESTIC_SHIPPING_RULES,
      dispatchMode: 'SHIPROCKET',
      destinationLatLng: { lat: 19.076, lng: 72.8777 },
      subtotalPaise: 100000,
      fallbackBaseFeePaise: 6900,
    });
    expect(panIndiaSr.distanceKm).toBeGreaterThan(500);
    expect(panIndiaSr.shippingFeePaise).toBe(9900);
    expect(panIndiaSr.freeAbovePaise).toBe(129900);
    expect(panIndiaSr.carrierLabel).toBe('Shiprocket Courier');
  });

  it('uses per-zone origin coordinates when saved on a map radius zone', () => {
    // Destination near Warangal (17.9689, 79.5941)
    // From Warangal farm origin -> ~0 km (₹29) instead of ~150+ km from Hyderabad hub (₹119)
    const fromFarmOrigin = calculateDomesticDistanceShipping({
      rules: DEFAULT_DOMESTIC_SHIPPING_RULES,
      dispatchMode: 'MANUAL',
      originLatLng: { lat: 17.9689, lng: 79.5941 },
      destinationLatLng: { lat: 17.98, lng: 79.6 },
      subtotalPaise: 30000,
      fallbackBaseFeePaise: 4900,
    });
    expect(fromFarmOrigin.distanceKm).toBeLessThan(5);
    expect(fromFarmOrigin.shippingFeePaise).toBe(2900);

    const fromDefaultHub = calculateDomesticDistanceShipping({
      rules: DEFAULT_DOMESTIC_SHIPPING_RULES,
      dispatchMode: 'MANUAL',
      destinationLatLng: { lat: 17.98, lng: 79.6 },
      subtotalPaise: 30000,
      fallbackBaseFeePaise: 4900,
    });
    expect(fromDefaultHub.distanceKm).toBeGreaterThan(100);
    expect(fromDefaultHub.shippingFeePaise).toBe(11900);
  });

  it('honors FREE_SHIPPING coupons and handles road multiplier + slab fallback cleanly', () => {
    const roadKm = computeEstimatedRoadKm(
      { lat: 17.4486, lng: 78.3908 },
      { lat: 17.52, lng: 78.3908 },
      1.25,
    );
    expect(roadKm).toBeGreaterThan(9);
    expect(roadKm).toBeLessThan(11);

    const couponFree = calculateDomesticDistanceShipping({
      rules: DEFAULT_DOMESTIC_SHIPPING_RULES,
      dispatchMode: 'SHIPROCKET',
      destinationLatLng: { lat: 28.6139, lng: 77.209 },
      subtotalPaise: 20000,
      fallbackBaseFeePaise: 6900,
      hasFreeShippingCoupon: true,
    });
    expect(couponFree.shippingFeePaise).toBe(0);

    // If distance falls in a gap between slabs (5..10), pick the next slab above (not the very last!)
    const gapMatch = selectDistanceSlab(
      [
        { id: 's1', label: '0-5', min_km: 0, max_km: 5, fee_paise: 2900, free_above_paise: null },
        { id: 's2', label: '10-20', min_km: 10, max_km: 20, fee_paise: 6000, free_above_paise: null },
        { id: 's3', label: '20+', min_km: 20, max_km: null, fee_paise: 12000, free_above_paise: null },
      ],
      7,
    );
    expect(gapMatch?.id).toBe('s2');

    // If all slabs are finite, distances beyond max fall back to highest slab
    const highest = selectDistanceSlab(
      [
        { id: 's1', label: '0-10', min_km: 0, max_km: 10, fee_paise: 3000, free_above_paise: null },
        { id: 's2', label: '10-20', min_km: 10, max_km: 20, fee_paise: 6000, free_above_paise: null },
      ],
      35,
    );
    expect(highest?.id).toBe('s2');
  });
});
