import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  attachCartCookies,
  hydrateCartPayload,
  loadOrMergeActiveCart,
  resolveCartOwner,
  saveActiveCartRow,
} from '@/lib/cart/server';
import { evaluateSeasonalWindow } from '@/lib/catalog/seasonal';
import { getDb, schema } from '@/lib/db';
import { type CartItemJson } from '@/lib/db/schema/orders';
import { getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

const mutateCartSchema = z.object({
  action: z.enum(['set_item', 'add_item', 'remove_item', 'clear', 'set_context']),
  variant_id: z.string().uuid().optional(),
  sku: z.string().min(1).max(80).optional(),
  quantity: z.number().int().min(0).max(50).optional(),
  destination_country_code: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
  pincode: z.string().regex(/^\d{6}$/).nullable().optional(),
  coupon_code: z.string().trim().max(50).nullable().optional(),
});

export async function GET() {
  try {
    const owner = await resolveCartOwner();
    const cart = await loadOrMergeActiveCart(owner);
    const payload = await hydrateCartPayload(cart);
    return attachCartCookies(NextResponse.json(payload), owner);
  } catch {
    return NextResponse.json({ error: 'Unable to load cart' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = mutateCartSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues.map((i) => i.message).join('; ') },
      { status: 400 },
    );
  }

  try {
    const owner = await resolveCartOwner();
    const db = getDb();
    const existing = await loadOrMergeActiveCart(owner);

    let items: CartItemJson[] = existing?.itemsJson ? [...existing.itemsJson] : [];
    let country = existing?.destinationCountryCode ?? 'IN';
    let pincode = existing?.pincode ?? null;
    let couponCode = existing?.couponCode ?? null;

    // Resolve SKU to variant_id if caller passed sku
    let targetVariantId = parsed.data.variant_id;
    if (!targetVariantId && parsed.data.sku) {
      const [v] = await db
        .select({ id: schema.productVariants.id })
        .from(schema.productVariants)
        .where(eq(schema.productVariants.sku, parsed.data.sku))
        .limit(1);
      targetVariantId = v?.id;
    }

    const { action, quantity } = parsed.data;
    if (action === 'clear') {
      items = [];
      couponCode = null;
    } else if (action === 'set_context') {
      if (parsed.data.destination_country_code) country = parsed.data.destination_country_code;
      if (parsed.data.pincode !== undefined) pincode = parsed.data.pincode;
      if (parsed.data.coupon_code !== undefined) couponCode = parsed.data.coupon_code;
    } else if (targetVariantId) {
      const idx = items.findIndex((i) => i.variant_id === targetVariantId);
      if (action === 'remove_item' || (action === 'set_item' && (quantity ?? 0) <= 0)) {
        items = items.filter((i) => i.variant_id !== targetVariantId);
      } else if (action === 'add_item' || action === 'set_item') {
        // Enforce Seasonal Harvest Window on server before adding to cart
        const [targetMeta] = await db
          .select({
            title: schema.products.title,
            isSeasonal: schema.products.isSeasonal,
            seasonLabel: schema.products.seasonLabel,
            seasonStartsOn: schema.products.seasonStartsOn,
            seasonEndsOn: schema.products.seasonEndsOn,
            estimatedDispatchDate: schema.products.estimatedDispatchDate,
          })
          .from(schema.productVariants)
          .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
          .where(eq(schema.productVariants.id, targetVariantId))
          .limit(1);

        if (targetMeta) {
          const seasonalEval = evaluateSeasonalWindow(targetMeta, getTodayIstIso());
          if (!seasonalEval.isOrderable) {
            return NextResponse.json(
              {
                error:
                  seasonalEval.statusMessage ??
                  `${targetMeta.title} is currently outside its seasonal harvest window.`,
                code: 'SEASONAL_WINDOW_CLOSED',
              },
              { status: 422 },
            );
          }
        }

        if (action === 'add_item') {
          const delta = Math.max(1, quantity ?? 1);
          if (idx >= 0) {
            items[idx] = {
              variant_id: targetVariantId,
              quantity: Math.min(50, items[idx]!.quantity + delta),
            };
          } else {
            items.push({ variant_id: targetVariantId, quantity: Math.min(50, delta) });
          }
        } else {
          const nextQty = Math.min(50, Math.max(1, quantity ?? 1));
          if (idx >= 0) items[idx] = { variant_id: targetVariantId, quantity: nextQty };
          else items.push({ variant_id: targetVariantId, quantity: nextQty });
        }
      }
    }

    await saveActiveCartRow(owner, existing, {
      itemsJson: items,
      destinationCountryCode: country,
      pincode,
      couponCode,
    });

    const hydrated = await hydrateCartPayload({
      itemsJson: items,
      destinationCountryCode: country,
      pincode,
      couponCode,
    });

    return attachCartCookies(NextResponse.json(hydrated), owner);
  } catch {
    return NextResponse.json({ error: 'Unable to update cart' }, { status: 503 });
  }
}
