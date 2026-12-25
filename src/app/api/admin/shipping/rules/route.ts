import { eq } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getRedisClient } from '@/lib/security/rate-limit';
import { getDomesticShippingRulesUncached } from '@/lib/settings/storefront-settings';
import {
  DOMESTIC_SHIPPING_RULES_KEY,
  domesticShippingRulesSchema,
} from '@/lib/shipping/domestic-rates';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requirePermission('shipping:manage');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return NextResponse.json({ error: code }, { status: code === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const rules = await getDomesticShippingRulesUncached();
  return NextResponse.json({ rules });
}

export async function PUT(request: Request) {
  let session;
  try {
    session = await requirePermission('shipping:manage');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED';
    return NextResponse.json({ error: code }, { status: code === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = domesticShippingRulesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid shipping distance slabs' },
      { status: 400 },
    );
  }

  // Sort slabs cleanly by min_km before persisting
  const normalized = {
    ...parsed.data,
    manual_slabs: [...parsed.data.manual_slabs].sort((a, b) => a.min_km - b.min_km),
    shiprocket_slabs: [...parsed.data.shiprocket_slabs].sort((a, b) => a.min_km - b.min_km),
  };

  const db = getDb();
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ valueJson: schema.storefrontSettings.valueJson })
      .from(schema.storefrontSettings)
      .where(eq(schema.storefrontSettings.key, DOMESTIC_SHIPPING_RULES_KEY))
      .limit(1);

    await tx
      .insert(schema.storefrontSettings)
      .values({
        key: DOMESTIC_SHIPPING_RULES_KEY,
        valueJson: normalized as unknown as Record<string, unknown>,
        updatedBy: session.user.id,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.storefrontSettings.key,
        set: {
          valueJson: normalized as unknown as Record<string, unknown>,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        },
      });

    await tx.insert(schema.auditLogs).values({
      actorUserId: session.user.id,
      action: 'DOMESTIC_SHIPPING_RULES_UPDATED',
      entityType: 'STOREFRONT_SETTINGS',
      entityId: session.user.id,
      beforeJson: existing?.valueJson ?? null,
      afterJson: normalized as unknown as Record<string, unknown>,
    });
  });

  // Invalidate cached per-PIN distance responses in Redis so new hub origin / road factor applies immediately
  const redis = getRedisClient();
  if (redis) {
    const activePins = await db
      .select({ pincode: schema.serviceablePincodes.pincode })
      .from(schema.serviceablePincodes);
    if (activePins.length > 0) {
      await Promise.allSettled(activePins.map((row) => redis.del(`frf:pin:${row.pincode}`)));
    }
  }

  revalidateTag('storefront-settings', 'max');
  revalidatePath('/admin/shipping');

  return NextResponse.json({ ok: true, rules: normalized });
}
