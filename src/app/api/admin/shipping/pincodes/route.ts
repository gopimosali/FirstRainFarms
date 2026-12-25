import { asc, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getRedisClient } from '@/lib/security/rate-limit';
import { lookupIndiaPincode } from '@/lib/shipping/india-pincodes';

export const dynamic = 'force-dynamic';

const upsertPincodesSchema = z.object({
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
  local_fresh_ok: z.boolean().default(true),
  delivery_slots: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  source_note: z.string().trim().max(200).optional(),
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
  const rows = await db
    .select()
    .from(schema.serviceablePincodes)
    .orderBy(
      asc(schema.serviceablePincodes.state),
      asc(schema.serviceablePincodes.city),
      asc(schema.serviceablePincodes.pincode),
    );

  const enriched = rows.map((row) => {
    const geo = lookupIndiaPincode(row.pincode);
    return {
      pincode: row.pincode,
      city: row.city,
      state: row.state,
      localFreshOk: row.localFreshOk,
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

  const rowsToUpsert = Array.from(byPin.values()).map((r) => ({
    pincode: r.pincode,
    city: r.city,
    state: r.state,
    localFreshOk: parsed.data.local_fresh_ok,
    deliverySlots: parsed.data.delivery_slots ?? [],
  }));

  const db = getDb();
  await db.transaction(async (tx) => {
    for (const row of rowsToUpsert) {
      await tx
        .insert(schema.serviceablePincodes)
        .values(row)
        .onConflictDoUpdate({
          target: schema.serviceablePincodes.pincode,
          set: {
            city: row.city,
            state: row.state,
            localFreshOk: row.localFreshOk,
            deliverySlots: row.deliverySlots,
          },
        });
    }

    await tx.insert(schema.auditLogs).values({
      actorUserId: session.user.id,
      action: 'SERVICEABLE_PINCODES_UPSERTED',
      entityType: 'SHIPPING_ZONE',
      entityId: session.user.id,
      afterJson: {
        count: rowsToUpsert.length,
        local_fresh_ok: parsed.data.local_fresh_ok,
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
    local_fresh_ok: parsed.data.local_fresh_ok,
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
