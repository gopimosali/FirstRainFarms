import { asc, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getRedisClient } from '@/lib/security/rate-limit';
import { getDomesticShippingRulesUncached } from '@/lib/settings/storefront-settings';
import {
  computeEstimatedRoadKm,
  dispatchModeSchema,
  normalizeDispatchMode,
  resolveDomesticOrigin,
} from '@/lib/shipping/domestic-rates';
import {
  buildVendorOriginCandidates,
  lookupIndiaPincode,
  resolveZoneOriginCandidate,
} from '@/lib/shipping/india-pincodes';

export const dynamic = 'force-dynamic';

const upsertPincodesSchema = z
  .object({
    pincodes: z
      .array(
        z.object({
          pincode: z.string().trim().regex(/^\d{6}$/, 'Each PIN must be 6 digits'),
          city: z.string().trim().min(1).max(100).optional(),
          state: z.string().trim().min(1).max(100).optional(),
        }),
      )
      .min(1, 'Select at least one PIN code')
      .max(500, 'You can save up to 500 PIN codes at once'),
    local_fresh_ok: z.boolean().optional(),
    dispatch_mode: dispatchModeSchema.optional(),
    origin_pincode: z
      .string()
      .trim()
      .regex(/^\d{6}$/)
      .nullable()
      .optional(),
    origin_lat: z.number().min(6).max(38).nullable().optional(),
    origin_lng: z.number().min(68).max(98).nullable().optional(),
    save_origin: z.boolean().optional(),
    clear_origin: z.boolean().optional(),
    delivery_slots: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
    source_note: z.string().trim().max(200).optional(),
  })
  .refine((d) => !(d.save_origin && d.clear_origin), {
    message: 'Cannot save and clear zone origin in the same request.',
  });

const deletePincodesSchema = z.object({
  pincodes: z
    .array(z.string().trim().regex(/^\d{6}$/))
    .min(1, 'Select at least one PIN code to remove')
    .max(500),
});

async function invalidatePincodeCache(pincodes: string[]) {
  const redis = getRedisClient();
  if (!redis || pincodes.length === 0) return;
  await Promise.allSettled(pincodes.map((pin) => redis.del(`frf:pin:${pin}`)));
}

export async function GET() {
  try {
    await requirePermission('shipping:manage');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return NextResponse.json({ error: code }, { status: code === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const db = getDb();
  const [rows, rules, activeVendors] = await Promise.all([
    db
      .select()
      .from(schema.serviceablePincodes)
      .orderBy(
        asc(schema.serviceablePincodes.state),
        asc(schema.serviceablePincodes.city),
        asc(schema.serviceablePincodes.pincode),
      ),
    getDomesticShippingRulesUncached(),
    db
      .select({
        pickupPincode: schema.vendors.pickupPincode,
        village: schema.vendors.village,
        businessName: schema.vendors.businessName,
      })
      .from(schema.vendors)
      .where(eq(schema.vendors.status, 'ACTIVE')),
  ]);

  const vendorOrigins = buildVendorOriginCandidates(activeVendors);

  const enriched = rows.map((row) => {
    const dispatchMode = normalizeDispatchMode(row.dispatchMode);
    const geo = lookupIndiaPincode(row.pincode);
    const zoneOrigin = resolveZoneOriginCandidate(row);
    const resolvedOrigin = resolveDomesticOrigin({
      rules,
      dispatchMode,
      zoneOrigin,
      vendorOrigins,
      destinationLatLng: geo ? { lat: geo.lat, lng: geo.lng } : null,
    });

    const distanceKm = geo
      ? computeEstimatedRoadKm(
          resolvedOrigin,
          { lat: geo.lat, lng: geo.lng },
          rules.road_distance_factor,
        )
      : null;

    return {
      pincode: row.pincode,
      city: row.city,
      state: row.state,
      localFreshOk: row.localFreshOk,
      dispatchMode,
      originPincode: row.originPincode ?? null,
      originLat: row.originLat ?? null,
      originLng: row.originLng ?? null,
      effectiveOriginSource: resolvedOrigin.source,
      effectiveOriginPincode: resolvedOrigin.pincode,
      effectiveOriginLabel: resolvedOrigin.label,
      distanceKm,
      deliverySlots: row.deliverySlots ?? [],
      lat: geo?.lat ?? null,
      lng: geo?.lng ?? null,
      places: geo?.places ?? '',
    };
  });

  return NextResponse.json({ pincodes: enriched });
}

export async function POST(request: Request) {
  let session;
  try {
    session = await requirePermission('shipping:manage');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return NextResponse.json({ error: code }, { status: code === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = upsertPincodesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid PIN code payload' },
      { status: 400 },
    );
  }

  // Deduplicate by PIN and fill city/state from the official India directory when omitted
  const byPin = new Map<string, { pincode: string; city: string; state: string }>();
  for (const item of parsed.data.pincodes) {
    const geo = lookupIndiaPincode(item.pincode);
    const city = item.city?.trim() || geo?.city || 'Unknown City';
    const state = item.state?.trim() || geo?.state || 'India';
    byPin.set(item.pincode, { pincode: item.pincode, city, state });
  }

  const hasExplicitOrigin =
    parsed.data.save_origin &&
    parsed.data.origin_lat != null &&
    parsed.data.origin_lng != null;

  const insertLocalFresh = parsed.data.local_fresh_ok ?? true;
  const insertDispatchMode = parsed.data.dispatch_mode ?? 'MANUAL';

  const rowsToUpsert = Array.from(byPin.values()).map((r) => ({
    pincode: r.pincode,
    city: r.city,
    state: r.state,
    localFreshOk: insertLocalFresh,
    dispatchMode: insertDispatchMode,
    originPincode: hasExplicitOrigin ? (parsed.data.origin_pincode ?? null) : null,
    originLat: hasExplicitOrigin ? (parsed.data.origin_lat ?? null) : null,
    originLng: hasExplicitOrigin ? (parsed.data.origin_lng ?? null) : null,
    deliverySlots: parsed.data.delivery_slots ?? [],
  }));

  const db = getDb();
  await db.transaction(async (tx) => {
    for (const row of rowsToUpsert) {
      const updateSet: Partial<typeof schema.serviceablePincodes.$inferInsert> = {
        city: row.city,
        state: row.state,
      };
      if (parsed.data.local_fresh_ok !== undefined) {
        updateSet.localFreshOk = parsed.data.local_fresh_ok;
      }
      if (parsed.data.dispatch_mode !== undefined) {
        updateSet.dispatchMode = parsed.data.dispatch_mode;
      }
      if (parsed.data.delivery_slots !== undefined) {
        updateSet.deliverySlots = parsed.data.delivery_slots;
      }
      if (hasExplicitOrigin) {
        updateSet.originPincode = parsed.data.origin_pincode ?? null;
        updateSet.originLat = parsed.data.origin_lat ?? null;
        updateSet.originLng = parsed.data.origin_lng ?? null;
      } else if (parsed.data.clear_origin) {
        updateSet.originPincode = null;
        updateSet.originLat = null;
        updateSet.originLng = null;
      }

      await tx
        .insert(schema.serviceablePincodes)
        .values(row)
        .onConflictDoUpdate({
          target: schema.serviceablePincodes.pincode,
          set: updateSet,
        });
    }

    await tx.insert(schema.auditLogs).values({
      actorUserId: session.user.id,
      action: 'SERVICEABLE_PINCODES_UPSERTED',
      entityType: 'SHIPPING_ZONE',
      entityId: session.user.id,
      afterJson: {
        count: rowsToUpsert.length,
        local_fresh_ok: parsed.data.local_fresh_ok ?? null,
        dispatch_mode: parsed.data.dispatch_mode ?? null,
        origin_pincode: hasExplicitOrigin ? (parsed.data.origin_pincode ?? null) : null,
        origin_lat: hasExplicitOrigin ? (parsed.data.origin_lat ?? null) : null,
        origin_lng: hasExplicitOrigin ? (parsed.data.origin_lng ?? null) : null,
        clear_origin: Boolean(parsed.data.clear_origin),
        sample_pincodes: rowsToUpsert.slice(0, 15).map((r) => r.pincode),
        source_note: parsed.data.source_note ?? null,
      },
    });
  });

  await invalidatePincodeCache(rowsToUpsert.map((r) => r.pincode));
  revalidatePath('/admin/shipping');

  return NextResponse.json({
    ok: true,
    saved_count: rowsToUpsert.length,
    local_fresh_ok: parsed.data.local_fresh_ok ?? insertLocalFresh,
    dispatch_mode: parsed.data.dispatch_mode ?? insertDispatchMode,
  });
}

export async function DELETE(request: Request) {
  let session;
  try {
    session = await requirePermission('shipping:manage');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return NextResponse.json({ error: code }, { status: code === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = deletePincodesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid delete payload' },
      { status: 400 },
    );
  }

  const uniquePins = Array.from(new Set(parsed.data.pincodes));
  const db = getDb();

  await db.transaction(async (tx) => {
    await tx
      .delete(schema.serviceablePincodes)
      .where(inArray(schema.serviceablePincodes.pincode, uniquePins));

    await tx.insert(schema.auditLogs).values({
      actorUserId: session.user.id,
      action: 'SERVICEABLE_PINCODES_REMOVED',
      entityType: 'SHIPPING_ZONE',
      entityId: session.user.id,
      afterJson: {
        count: uniquePins.length,
        pincodes: uniquePins.slice(0, 25),
      },
    });
  });

  await invalidatePincodeCache(uniquePins);
  revalidatePath('/admin/shipping');

  return NextResponse.json({
    ok: true,
    removed_count: uniquePins.length,
  });
}
