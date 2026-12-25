import { z } from 'zod';

export const DOMESTIC_SHIPPING_RULES_KEY = 'domestic_shipping_rules';

export const dispatchModeSchema = z.enum(['MANUAL', 'SHIPROCKET']);
export type DispatchMode = z.infer<typeof dispatchModeSchema>;

export const distanceSlabSchema = z
  .object({
    id: z.string().trim().min(1).max(60),
    label: z.string().trim().min(1, 'Slab label is required').max(80),
    min_km: z.number().min(0, 'Min km must be >= 0').max(10000),
    max_km: z.number().positive('Max km must be > 0').max(10000).nullable(),
    fee_paise: z.number().int('Fee must be in integer paise').min(0).max(5_000_000),
    free_above_paise: z.number().int().min(100).max(50_000_000).nullable(),
  })
  .refine((s) => s.max_km === null || s.max_km > s.min_km, {
    message: 'Max km must be greater than min km (or blank for open-ended)',
  });

export type DistanceSlab = z.infer<typeof distanceSlabSchema>;

const slabListSchema = z
  .array(distanceSlabSchema)
  .min(1, 'At least one distance slab is required')
  .max(20, 'Maximum 20 distance slabs per mode')
  .superRefine((slabs, ctx) => {
    const sorted = [...slabs].sort((a, b) => a.min_km - b.min_km);
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1]!;
      const curr = sorted[i]!;
      if (prev.max_km === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Open-ended slab "${prev.label}" (${prev.min_km}+ km) must be the final slab.`,
        });
        return;
      }
      if (curr.min_km < prev.max_km) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Distance slabs "${prev.label}" and "${curr.label}" overlap (${prev.min_km}–${prev.max_km} km vs ${curr.min_km} km).`,
        });
        return;
      }
    }
  });

export const domesticShippingRulesSchema = z.object({
  default_origin_pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter a valid 6-digit Indian Hub PIN code'),
  default_origin_label: z.string().trim().min(2, 'Hub label is required').max(120),
  default_origin_lat: z.number().min(6, 'Latitude must be within India (6–38)').max(38),
  default_origin_lng: z.number().min(68, 'Longitude must be within India (68–98)').max(98),
  road_distance_factor: z
    .number()
    .min(1, 'Road multiplier must be at least 1.0')
    .max(2, 'Road multiplier cannot exceed 2.0')
    .default(1.25),
  manual_slabs: slabListSchema,
  shiprocket_slabs: slabListSchema,
});

export type DomesticShippingRules = z.infer<typeof domesticShippingRulesSchema>;

export const DEFAULT_DOMESTIC_SHIPPING_RULES: DomesticShippingRules = {
  default_origin_pincode: '500081',
  default_origin_label: 'Hyderabad Farm Hub',
  default_origin_lat: 17.4486,
  default_origin_lng: 78.3908,
  road_distance_factor: 1.25,
  manual_slabs: [
    {
      id: 'manual-0-5',
      label: 'Nearby Farm Zone (0–5 km)',
      min_km: 0,
      max_km: 5,
      fee_paise: 2900,
      free_above_paise: 49900,
    },
    {
      id: 'manual-5-15',
      label: 'Local Delivery (5–15 km)',
      min_km: 5,
      max_km: 15,
      fee_paise: 4900,
      free_above_paise: 59900,
    },
    {
      id: 'manual-15-30',
      label: 'Extended Local (15–30 km)',
      min_km: 15,
      max_km: 30,
      fee_paise: 7900,
      free_above_paise: 99900,
    },
    {
      id: 'manual-30-plus',
      label: 'Outer Local (30+ km)',
      min_km: 30,
      max_km: null,
      fee_paise: 11900,
      free_above_paise: 149900,
    },
  ],
  shiprocket_slabs: [
    {
      id: 'sr-0-50',
      label: 'City / Nearby Courier (0–50 km)',
      min_km: 0,
      max_km: 50,
      fee_paise: 5900,
      free_above_paise: 99900,
    },
    {
      id: 'sr-50-500',
      label: 'Regional Courier (50–500 km)',
      min_km: 50,
      max_km: 500,
      fee_paise: 7900,
      free_above_paise: 99900,
    },
    {
      id: 'sr-500-plus',
      label: 'Pan-India Courier (500+ km)',
      min_km: 500,
      max_km: null,
      fee_paise: 9900,
      free_above_paise: 129900,
    },
  ],
};

const EARTH_RADIUS_KM = 6371;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Pure great-circle distance in km (client & server safe, zero Node fs imports).
 */
export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function computeEstimatedRoadKm(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  roadDistanceFactor = 1.25,
): number {
  const straightKm = calculateHaversineKm(
    origin.lat,
    origin.lng,
    destination.lat,
    destination.lng,
  );
  return Math.round(straightKm * roadDistanceFactor * 10) / 10;
}

export function formatDispatchModeLabel(mode: DispatchMode): string {
  return mode === 'SHIPROCKET' ? 'Shiprocket Courier' : 'Farmer / Local Delivery';
}

export function formatDispatchModeShort(mode: DispatchMode): string {
  return mode === 'SHIPROCKET' ? 'Shiprocket' : 'Manual (Farmer / Rider)';
}

export function normalizeDispatchMode(raw: string | null | undefined): DispatchMode {
  return raw === 'SHIPROCKET' ? 'SHIPROCKET' : 'MANUAL';
}

export function selectDistanceSlab(slabs: DistanceSlab[], distanceKm: number): DistanceSlab | null {
  if (slabs.length === 0) return null;
  const sorted = [...slabs].sort((a, b) => a.min_km - b.min_km);

  for (const slab of sorted) {
    if (distanceKm >= slab.min_km && (slab.max_km === null || distanceKm <= slab.max_km)) {
      return slab;
    }
  }

  // If distance falls in a gap between slabs (or below the lowest min_km), pick the next slab above
  const nextAbove = sorted.find((slab) => slab.min_km > distanceKm);
  if (nextAbove) {
    return nextAbove;
  }

  // Only when distance exceeds all finite max_km slabs, fall back to the highest slab
  return sorted[sorted.length - 1]!;
}

export interface DomesticDistanceShippingInput {
  rules: DomesticShippingRules;
  dispatchMode: DispatchMode;
  destinationLatLng: { lat: number; lng: number } | null;
  originLatLng?: { lat: number; lng: number } | null;
  subtotalPaise: number;
  fallbackBaseFeePaise: number;
  fallbackFreeAbovePaise?: number | null;
  hasFreeShippingCoupon?: boolean;
}

export interface DomesticDistanceShippingResult {
  shippingFeePaise: number;
  baseSlabFeePaise: number;
  freeAbovePaise: number | null;
  dispatchMode: DispatchMode;
  carrierLabel: string;
  distanceKm: number | null;
  matchedSlabId: string | null;
  matchedSlabLabel: string | null;
}

/**
 * Single source of truth for domestic INR shipping calculation across both
 * `/api/shipping/quote` and `checkout/engine.ts` (`createOrder`).
 * All monetary amounts are strictly integer paise; all distances are in km.
 */
export function calculateDomesticDistanceShipping(
  input: DomesticDistanceShippingInput,
): DomesticDistanceShippingResult {
  const mode = input.dispatchMode;
  const slabs = mode === 'SHIPROCKET' ? input.rules.shiprocket_slabs : input.rules.manual_slabs;
  const carrierLabel = formatDispatchModeLabel(mode);

  const origin = input.originLatLng ?? {
    lat: input.rules.default_origin_lat,
    lng: input.rules.default_origin_lng,
  };

  if (!input.destinationLatLng || slabs.length === 0) {
    const freeAbove = input.fallbackFreeAbovePaise ?? 99900;
    const baseFee = input.fallbackBaseFeePaise || 6900;
    const fee =
      input.hasFreeShippingCoupon || (freeAbove !== null && input.subtotalPaise >= freeAbove)
        ? 0
        : baseFee;
    return {
      shippingFeePaise: fee,
      baseSlabFeePaise: baseFee,
      freeAbovePaise: freeAbove,
      dispatchMode: mode,
      carrierLabel,
      distanceKm: null,
      matchedSlabId: null,
      matchedSlabLabel: null,
    };
  }

  const distanceKm = computeEstimatedRoadKm(
    origin,
    input.destinationLatLng,
    input.rules.road_distance_factor,
  );
  const slab = selectDistanceSlab(slabs, distanceKm);

  if (!slab) {
    const freeAbove = input.fallbackFreeAbovePaise ?? 99900;
    const baseFee = input.fallbackBaseFeePaise || 6900;
    const fee =
      input.hasFreeShippingCoupon || (freeAbove !== null && input.subtotalPaise >= freeAbove)
        ? 0
        : baseFee;
    return {
      shippingFeePaise: fee,
      baseSlabFeePaise: baseFee,
      freeAbovePaise: freeAbove,
      dispatchMode: mode,
      carrierLabel,
      distanceKm,
      matchedSlabId: null,
      matchedSlabLabel: null,
    };
  }

  const isFree =
    Boolean(input.hasFreeShippingCoupon) ||
    (slab.free_above_paise !== null && input.subtotalPaise >= slab.free_above_paise);

  return {
    shippingFeePaise: isFree ? 0 : slab.fee_paise,
    baseSlabFeePaise: slab.fee_paise,
    freeAbovePaise: slab.free_above_paise,
    dispatchMode: mode,
    carrierLabel,
    distanceKm,
    matchedSlabId: slab.id,
    matchedSlabLabel: slab.label,
  };
}
