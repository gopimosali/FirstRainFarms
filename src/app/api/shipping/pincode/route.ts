import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { getRedisClient } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const pincodeSchema = z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit Indian PIN code');

export async function GET(request: Request) {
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
    const [row] = await db
      .select()
      .from(schema.serviceablePincodes)
      .where(eq(schema.serviceablePincodes.pincode, pincode))
      .limit(1);

    const payload = row
      ? {
          serviceable: true,
          pincode: row.pincode,
          city: row.city,
          state: row.state,
          local_fresh_ok: row.localFreshOk,
          delivery_slots: row.deliverySlots ?? [],
          eta_days: row.localFreshOk ? '1–2 days' : '3–5 days',
        }
      : {
          serviceable: false,
          pincode,
          error: 'This PIN code is not yet in our serviceable courier network.',
        };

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
