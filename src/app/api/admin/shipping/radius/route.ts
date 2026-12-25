import { inArray } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { normalizeDispatchMode, type DispatchMode } from '@/lib/shipping/domestic-rates';
import {
  findPincodesInRadius,
  lookupIndiaPincode,
  searchIndiaPincodes,
} from '@/lib/shipping/india-pincodes';

export const dynamic = 'force-dynamic';

const radiusQuerySchema = z.object({
  pincode: z.string().regex(/^\d{6}$/).optional(),
  lat: z.coerce.number().min(6).max(38).optional(),
  lng: z.coerce.number().min(68).max(98).optional(),
  label: z.string().trim().max(160).optional(),
  radius_km: z.coerce.number().min(1).max(200).default(10),
  buffer_km: z.coerce.number().min(0).max(25).default(5),
});

export async function GET(request: Request) {
  try {
    await requirePermission('shipping:manage');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return NextResponse.json({ error: code }, { status: code === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const { searchParams } = new URL(request.url);

  // Mode 1: Autocomplete search by PIN prefix, village, city, or state
  const q = searchParams.get('q')?.trim();
  if (q !== undefined) {
    const suggestions = searchIndiaPincodes(q, 12);
    return NextResponse.json({ suggestions });
  }

  // Mode 2: Radius search around a PIN code or explicit map coordinates
  const parsed = radiusQuerySchema.safeParse({
    pincode: searchParams.get('pincode')?.trim() || undefined,
    lat: searchParams.get('lat') ?? undefined,
    lng: searchParams.get('lng') ?? undefined,
    label: searchParams.get('label') ?? undefined,
    radius_km: searchParams.get('radius_km') ?? 10,
    buffer_km: searchParams.get('buffer_km') ?? 5,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid radius parameters' },
      { status: 400 },
    );
  }

  let centerLat = parsed.data.lat;
  let centerLng = parsed.data.lng;
  let centerLabel = parsed.data.label ?? '';
  const centerPincode: string | null = parsed.data.pincode ?? null;

  if (parsed.data.pincode) {
    const rec = lookupIndiaPincode(parsed.data.pincode);
    if (!rec) {
      return NextResponse.json(
        { error: `PIN code ${parsed.data.pincode} was not found in the India PIN directory.` },
        { status: 404 },
      );
    }
    centerLat = rec.lat;
    centerLng = rec.lng;
    centerLabel = `${rec.pincode} · ${rec.places.split(', ')[0] || rec.city}, ${rec.state}`;
  }

  if (centerLat === undefined || centerLng === undefined) {
    return NextResponse.json(
      { error: 'Provide either a 6-digit pincode or lat & lng coordinates.' },
      { status: 400 },
    );
  }

  const matches = findPincodesInRadius({
    lat: centerLat,
    lng: centerLng,
    radiusKm: parsed.data.radius_km,
    bufferKm: parsed.data.buffer_km,
  });

  // Annotate which matching PIN codes are already active in serviceable_pincodes
  const activeMap = new Map<
    string,
    { localFreshOk: boolean; dispatchMode: DispatchMode; deliverySlots: string[] | null }
  >();

  if (matches.length > 0) {
    const db = getDb();
    const existing = await db
      .select({
        pincode: schema.serviceablePincodes.pincode,
        localFreshOk: schema.serviceablePincodes.localFreshOk,
        dispatchMode: schema.serviceablePincodes.dispatchMode,
        deliverySlots: schema.serviceablePincodes.deliverySlots,
      })
      .from(schema.serviceablePincodes)
      .where(
        inArray(
          schema.serviceablePincodes.pincode,
          matches.map((m) => m.pincode),
        ),
      );
    for (const row of existing) {
      activeMap.set(row.pincode, {
        localFreshOk: row.localFreshOk,
        dispatchMode: normalizeDispatchMode(row.dispatchMode),
        deliverySlots: row.deliverySlots,
      });
    }
  }

  return NextResponse.json({
    center: {
      lat: centerLat,
      lng: centerLng,
      pincode: centerPincode,
      label: centerLabel || `${centerLat.toFixed(4)}, ${centerLng.toFixed(4)}`,
    },
    radius_km: parsed.data.radius_km,
    buffer_km: parsed.data.buffer_km,
    matches: matches.map((m) => {
      const existing = activeMap.get(m.pincode);
      return {
        ...m,
        isActive: Boolean(existing),
        localFreshOk: existing?.localFreshOk ?? false,
        dispatchMode: existing?.dispatchMode ?? null,
        deliverySlots: existing?.deliverySlots ?? [],
      };
    }),
  });
}
