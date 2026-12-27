import { and, eq, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { checkSlidingLimit, getRedisClient } from '@/lib/security/rate-limit';
import { getDomesticShippingRules } from '@/lib/settings/storefront-settings';
import {
  computeEstimatedRoadKm,
  formatDispatchModeLabel,
  normalizeDispatchMode,
  resolveDomesticOrigin,
  shouldUseVendorOrigin,
} from '@/lib/shipping/domestic-rates';
import {
  buildVendorOriginCandidates,
  lookupIndiaPincode,
  resolveZoneOriginCandidate,
} from '@/lib/shipping/india-pincodes';

export const dynamic = 'force-dynamic';

const pincodeSchema = z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit Indian PIN code');
const uuidSchema = z.string().uuid();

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

  const rawProductId = searchParams.get('product_id')?.trim() ?? '';
  const productIdParsed = rawProductId ? uuidSchema.safeParse(rawProductId) : null;
  const productId = productIdParsed?.success ? productIdParsed.data : null;

  const pincode = parsed.data;
  const cacheKey = `frf:pin:${pincode}`;
  const redis = getRedisClient();

  // Only serve/populate the shared per-PIN Redis cache for generic (non-product-specific) lookups
  if (redis && !productId) {
    const cached = await redis.get<Record<string, unknown>>(cacheKey).catch(() => null);
    if (cached) return NextResponse.json(cached);
  }

  try {
    const db = getDb();
    const [[row], rules, productVendorRows] = await Promise.all([
      db
        .select()
        .from(schema.serviceablePincodes)
        .where(eq(schema.serviceablePincodes.pincode, pincode))
        .limit(1),
      getDomesticShippingRules(),
      productId
        ? db
            .select({
              pickupPincode: schema.vendors.pickupPincode,
              village: schema.vendors.village,
              businessName: schema.vendors.businessName,
            })
            .from(schema.products)
            .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
            .where(
              and(
                eq(schema.products.id, productId),
                eq(schema.products.approvalStatus, 'APPROVED'),
                isNull(schema.products.deletedAt),
                eq(schema.vendors.status, 'ACTIVE'),
              ),
            )
            .limit(1)
        : Promise.resolve([]),
    ]);

    let payload: Record<string, unknown>;
    if (row) {
      const dispatchMode = normalizeDispatchMode(row.dispatchMode);
      const destGeo = lookupIndiaPincode(row.pincode);
      const zoneOrigin = resolveZoneOriginCandidate(row);
      const vendorOrigins = buildVendorOriginCandidates(productVendorRows);

      // For generic PIN checks (no product_id), avoid showing a misleading Default Hub distance
      // when vendor pickup auto-origin is active and no per-zone origin is pinned.
      const deferToProductVendor =
        !productId &&
        !zoneOrigin &&
        shouldUseVendorOrigin(rules.vendor_origin_scope, dispatchMode);

      const resolvedOrigin = deferToProductVendor
        ? null
        : resolveDomesticOrigin({
            rules,
            dispatchMode,
            zoneOrigin,
            vendorOrigins,
            destinationLatLng: destGeo ? { lat: destGeo.lat, lng: destGeo.lng } : null,
          });

      const distanceKm =
        destGeo && resolvedOrigin
          ? computeEstimatedRoadKm(
              resolvedOrigin,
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
        origin_source: deferToProductVendor ? 'VENDOR' : (resolvedOrigin?.source ?? 'DEFAULT_HUB'),
        origin_pincode: resolvedOrigin?.pincode ?? null,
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

    if (redis && !productId) {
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
