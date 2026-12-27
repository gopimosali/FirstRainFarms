import { describe, expect, it } from 'vitest';
import {
  calculateDomesticDistanceShipping,
  computeEstimatedRoadKm,
  DEFAULT_DOMESTIC_SHIPPING_RULES,
  domesticShippingRulesSchema,
  resolveDomesticOrigin,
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

  it('auto-resolves origin from vendor pickupPincode per vendor_origin_scope and respects precedence', () => {
    const ambaripetOrigin = {
      lat: 18.376,
      lng: 79.2449,
      pincode: '505455',
      label: 'Ambaripet',
    };
    const karimNagarDest = { lat: 18.376, lng: 79.2449 }; // 505327

    // 1. Default scope is MANUAL_ONLY: MANUAL PIN without zone origin uses vendor pickup PIN (0 km -> ₹29)
    const manualAuto = calculateDomesticDistanceShipping({
      rules: DEFAULT_DOMESTIC_SHIPPING_RULES,
      dispatchMode: 'MANUAL',
      destinationLatLng: karimNagarDest,
      vendorOrigins: [ambaripetOrigin],
      subtotalPaise: 30000,
      fallbackBaseFeePaise: 4900,
    });
    expect(manualAuto.originSource).toBe('VENDOR');
    expect(manualAuto.originPincode).toBe('505455');
    expect(manualAuto.distanceKm).toBe(0);
    expect(manualAuto.shippingFeePaise).toBe(2900);

    // 2. Under MANUAL_ONLY, SHIPROCKET PIN without zone origin still uses Default Hub (500081 -> ~171 km -> ₹79)
    const srUnderManualOnly = calculateDomesticDistanceShipping({
      rules: DEFAULT_DOMESTIC_SHIPPING_RULES,
      dispatchMode: 'SHIPROCKET',
      destinationLatLng: karimNagarDest,
      vendorOrigins: [ambaripetOrigin],
      subtotalPaise: 30000,
      fallbackBaseFeePaise: 6900,
    });
    expect(srUnderManualOnly.originSource).toBe('DEFAULT_HUB');
    expect(srUnderManualOnly.originPincode).toBe('500081');
    expect(srUnderManualOnly.distanceKm).toBeGreaterThan(100);
    expect(srUnderManualOnly.shippingFeePaise).toBe(7900);

    // 3. Under ALL, SHIPROCKET PIN without zone origin also uses vendor pickup PIN (0 km -> ₹59)
    const srUnderAll = calculateDomesticDistanceShipping({
      rules: { ...DEFAULT_DOMESTIC_SHIPPING_RULES, vendor_origin_scope: 'ALL' },
      dispatchMode: 'SHIPROCKET',
      destinationLatLng: karimNagarDest,
      vendorOrigins: [ambaripetOrigin],
      subtotalPaise: 30000,
      fallbackBaseFeePaise: 6900,
    });
    expect(srUnderAll.originSource).toBe('VENDOR');
    expect(srUnderAll.originPincode).toBe('505455');
    expect(srUnderAll.distanceKm).toBe(0);
    expect(srUnderAll.shippingFeePaise).toBe(5900);

    // 4. Under OFF, MANUAL PIN without zone origin ignores vendor pickup PIN and uses Default Hub
    const manualUnderOff = calculateDomesticDistanceShipping({
      rules: { ...DEFAULT_DOMESTIC_SHIPPING_RULES, vendor_origin_scope: 'OFF' },
      dispatchMode: 'MANUAL',
      destinationLatLng: karimNagarDest,
      vendorOrigins: [ambaripetOrigin],
      subtotalPaise: 30000,
      fallbackBaseFeePaise: 4900,
    });
    expect(manualUnderOff.originSource).toBe('DEFAULT_HUB');
    expect(manualUnderOff.originPincode).toBe('500081');
    expect(manualUnderOff.distanceKm).toBeGreaterThan(100);

    // 5. Explicit per-zone origin always takes highest precedence over vendor pickup PIN
    const zoneOverride = calculateDomesticDistanceShipping({
      rules: { ...DEFAULT_DOMESTIC_SHIPPING_RULES, vendor_origin_scope: 'ALL' },
      dispatchMode: 'MANUAL',
      originLatLng: { lat: 17.9689, lng: 79.5941 },
      originPincode: '506001',
      destinationLatLng: karimNagarDest,
      vendorOrigins: [ambaripetOrigin],
      subtotalPaise: 30000,
      fallbackBaseFeePaise: 4900,
    });
    expect(zoneOverride.originSource).toBe('ZONE');
    expect(zoneOverride.originPincode).toBe('506001');
    expect(zoneOverride.distanceKm).toBeGreaterThan(50);

    // 6. Multi-vendor cart picks the farthest vendor deterministically regardless of input order
    const hyderabadVendor = {
      lat: 17.4486,
      lng: 78.3908,
      pincode: '500081',
      label: 'Hyderabad Producer',
    };
    const multiA = resolveDomesticOrigin({
      rules: DEFAULT_DOMESTIC_SHIPPING_RULES,
      dispatchMode: 'MANUAL',
      vendorOrigins: [ambaripetOrigin, hyderabadVendor],
      destinationLatLng: karimNagarDest,
    });
    const multiB = resolveDomesticOrigin({
      rules: DEFAULT_DOMESTIC_SHIPPING_RULES,
      dispatchMode: 'MANUAL',
      vendorOrigins: [hyderabadVendor, ambaripetOrigin],
      destinationLatLng: karimNagarDest,
    });
    expect(multiA.source).toBe('VENDOR');
    expect(multiA.pincode).toBe('500081');
    expect(multiB.pincode).toBe('500081');

    // 7. Missing/empty vendorOrigins falls back cleanly to Default Hub
    const emptyVendors = resolveDomesticOrigin({
      rules: DEFAULT_DOMESTIC_SHIPPING_RULES,
      dispatchMode: 'MANUAL',
      vendorOrigins: [],
      destinationLatLng: karimNagarDest,
    });
    expect(emptyVendors.source).toBe('DEFAULT_HUB');
    expect(emptyVendors.pincode).toBe('500081');

    // 8. Legacy persisted JSON without vendor_origin_scope defaults cleanly to MANUAL_ONLY
    const legacyRules: Record<string, unknown> = { ...DEFAULT_DOMESTIC_SHIPPING_RULES };
    delete legacyRules.vendor_origin_scope;
    const parsedLegacy = domesticShippingRulesSchema.parse(legacyRules);
    expect(parsedLegacy.vendor_origin_scope).toBe('MANUAL_ONLY');
  });
});
