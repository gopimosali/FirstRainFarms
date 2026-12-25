import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { checkSlidingLimit, getRedisClient } from '@/lib/security/rate-limit';
import { getDomesticShippingRules } from '@/lib/settings/storefront-settings';
import {
  computeEstimatedRoadKm,
  formatDispatchModeLabel,
  normalizeDispatchMode,
} from '@/lib/shipping/domestic-rates';
import { lookupIndiaPincode } from '@/lib/shipping/india-pincodes';

export const dynamic = 'force-dynamic';

const pincodeSchema = z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit Indian PIN code');

export async function GET(request: Request) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';
  const rl = await checkSlidingLimit({
    prefix: 'shipping:pincode',
    identifier: ip,
    requests: 60,
    window: '1 m',
    failOpen: true,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { serviceable: false, error: 'Too many PIN checks. Please try again in a moment.' },
      { status: 429 },
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = pincodeSchema.safeParse(searchParams.get('pincode')?.trim() ?? '');
  if (!parsed.success) {
    return NextResponse.json(
      { serviceable: false, error: parsed.error.issues[0]?.message ?? 'Invalid PIN code' },
      { status: 400 },
    );
  }

  const pincode = parsed.data;
  const cacheKey = `frf:pin:${pincode}`;
  const redis = getRedisClient();

  if (redis) {
    const cached = await redis.get<Record<string, unknown>>(cacheKey).catch(() => null);
    if (cached) return NextResponse.json(cached);
  }

  try {
    const db = getDb();
    const [[row], rules] = await Promise.all([
      db
        .select()
        .from(schema.serviceablePincodes)
        .where(eq(schema.serviceablePincodes.pincode, pincode))
        .limit(1),
      getDomesticShippingRules(),
    ]);

    let payload: Record<string, unknown>;
    if (row) {
      const dispatchMode = normalizeDispatchMode(row.dispatchMode);
      const destGeo = lookupIndiaPincode(row.pincode);
      const originPinGeo = row.originPincode ? lookupIndiaPincode(row.originPincode) : null;
      const originCoords =
        row.originLat != null && row.originLng != null
          ? { lat: row.originLat, lng: row.originLng }
          : originPinGeo
            ? { lat: originPinGeo.lat, lng: originPinGeo.lng }
            : { lat: rules.default_origin_lat, lng: rules.default_origin_lng };
      const distanceKm = destGeo
        ? computeEstimatedRoadKm(
            originCoords,
            { lat: destGeo.lat, lng: destGeo.lng },
            rules.road_distance_factor,
          )
        : null;

      payload = {
        serviceable: true,
        pincode: row.pincode,
        city: row.city,
        state: row.state,
        local_fresh_ok: row.localFreshOk,
        dispatch_mode: dispatchMode,
        carrier_label: formatDispatchModeLabel(dispatchMode),
        distance_km: distanceKm,
        delivery_slots: row.deliverySlots ?? [],
        eta_days: row.localFreshOk || dispatchMode === 'MANUAL' ? '1–2 days' : '3–5 days',
      };
    } else {
      payload = {
        serviceable: false,
        pincode,
        error: 'This PIN code is not yet in our serviceable delivery network.',
      };
    }

    if (redis) {
      await redis.set(cacheKey, payload, { ex: 3600 }).catch(() => {});
    }

    return NextResponse.json(payload);
  } catch {
    return NextResponse.json(
      { serviceable: false, error: 'Unable to verify PIN code right now.' },
      { status: 503 },
    );
  }
}
