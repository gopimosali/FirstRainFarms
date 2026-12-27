import crypto from 'node:crypto';
import { and, asc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getFreshSessionWithPermissions,
  signGuestCookieValue,
  verifyGuestCookieValue,
} from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { evaluateSeasonalWindow, isProductOrderableBySeason } from '@/lib/catalog/seasonal';
import { remainingMadeToOrderCapacity } from '@/lib/checkout/made-to-order-rules';
import { type CartItemJson } from '@/lib/db/schema/orders';
import { getGuestCookieSecrets, isProdRuntime } from '@/lib/env';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

const GUEST_CART_COOKIE = 'frf_guest_cart';

const mutateCartSchema = z.object({
  action: z.enum(['set_item', 'add_item', 'remove_item', 'clear', 'set_context']),
  variant_id: z.string().uuid().optional(),
  sku: z.string().min(1).max(80).optional(),
  quantity: z.number().int().min(0).max(50).optional(),
  destination_country_code: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
  pincode: z.string().regex(/^\d{6}$/).nullable().optional(),
  coupon_code: z.string().trim().max(50).nullable().optional(),
});

async function resolveCartOwner() {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (session?.user?.id) {
    return { userId: session.user.id, guestToken: null as string | null, setCookie: null as string | null };
  }

  const cookieStore = await cookies();
  const raw = cookieStore.get(GUEST_CART_COOKIE)?.value;
  const secrets = getGuestCookieSecrets();
  const verified = raw ? verifyGuestCookieValue(raw, secrets) : null;
  if (verified) {
    return { userId: null as string | null, guestToken: verified, setCookie: null as string | null };
  }

  const freshToken = crypto.randomBytes(24).toString('base64url');
  const signed = signGuestCookieValue(freshToken, secrets.current, { ttlSeconds: 60 * 60 * 24 * 30 });
  return { userId: null as string | null, guestToken: freshToken, setCookie: signed };
}

async function hydrateCartPayload(cartRow: {
  itemsJson: CartItemJson[];
  destinationCountryCode: string;
  pincode: string | null;
  couponCode: string | null;
} | null) {
  const db = getDb();
  const todayIst = getTodayIstIso();
  const rawItems = cartRow?.itemsJson ?? [];
  const country = cartRow?.destinationCountryCode ?? 'IN';
  const isExport = country !== 'IN';

  // Fetch DB-resolved trial upsell item (F7: never hardcode UUID or price in client)
  const trialRows = await db
    .select({
      variant: schema.productVariants,
      product: schema.products,
    })
    .from(schema.productVariants)
    .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
    .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
    .where(
      and(
        eq(schema.productVariants.isTrialSize, true),
        eq(schema.productVariants.isActive, true),
        eq(schema.products.approvalStatus, 'APPROVED'),
        isNull(schema.products.deletedAt),
        eq(schema.vendors.status, 'ACTIVE'),
      ),
    )
    .orderBy(asc(schema.productVariants.salePricePaise))
    .limit(3);

  const variantIds = Array.from(
    new Set([...rawItems.map((i) => i.variant_id), ...trialRows.map((t) => t.variant.id)]),
  );

  if (variantIds.length === 0) {
    return {
      items: [],
      upsells: [],
      subtotal_paise: 0,
      destination_country_code: country,
      pincode: cartRow?.pincode ?? null,
      coupon_code: cartRow?.couponCode ?? null,
    };
  }

  const variants = await db
    .select({
      variant: schema.productVariants,
      product: schema.products,
    })
    .from(schema.productVariants)
    .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
    .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
    .where(
      and(
        inArray(schema.productVariants.id, variantIds),
        eq(schema.productVariants.isActive, true),
        eq(schema.products.approvalStatus, 'APPROVED'),
        isNull(schema.products.deletedAt),
        eq(schema.vendors.status, 'ACTIVE'),
      ),
    );

  const batches = await db
    .select()
    .from(schema.productBatches)
    .where(
      and(
        inArray(schema.productBatches.variantId, variantIds),
        eq(schema.productBatches.status, 'ACTIVE'),
        gt(schema.productBatches.expiryDate, todayIst),
        sql`(on_hand - reserved) > 0`,
      ),
    );

  const mtoWindows = await db
    .select({
      variantId: schema.madeToOrderWindows.variantId,
      capacity: schema.madeToOrderWindows.capacity,
      reserved: schema.madeToOrderWindows.reserved,
      committed: schema.madeToOrderWindows.committed,
    })
    .from(schema.madeToOrderWindows)
    .where(
      and(
        inArray(schema.madeToOrderWindows.variantId, variantIds),
        eq(schema.madeToOrderWindows.status, 'OPEN'),
      ),
    );
  const mtoAvailableByVariant = new Map(
    mtoWindows.map((window) => [
      window.variantId,
      remainingMadeToOrderCapacity(window),
    ]),
  );

  const variantMap = new Map(variants.map((v) => [v.variant.id, v]));
  const stockByVariant = new Map<string, number>();
  for (const b of batches) {
    const meta = variantMap.get(b.variantId);
    if (!meta || meta.variant.isMadeToOrder) continue;
    const minDays = isExport ? meta.product.minShippableDaysIntl : meta.product.minShippableDays;
    if (b.expiryDate <= addDaysIso(todayIst, minDays)) continue;
    stockByVariant.set(b.variantId, (stockByVariant.get(b.variantId) ?? 0) + (b.onHand - b.reserved));
  }
  for (const [variantId, meta] of variantMap) {
    if (meta.variant.isMadeToOrder && !isExport) {
      stockByVariant.set(variantId, mtoAvailableByVariant.get(variantId) ?? 0);
    }
  }

  const hydratedItems = [];
  let subtotalPaise = 0;
  for (const item of rawItems) {
    const meta = variantMap.get(item.variant_id);
    if (!meta) continue;
    if (!isProductOrderableBySeason(meta.product, todayIst)) continue;
    const maxStock = stockByVariant.get(item.variant_id) ?? 0;
    if (maxStock <= 0) continue;
    const cappedQty = Math.min(Math.max(1, item.quantity), maxStock, 50);
    subtotalPaise += meta.variant.salePricePaise * cappedQty;
    hydratedItems.push({
      variant_id: meta.variant.id,
      product_slug: meta.product.slug,
      title: meta.product.title,
      variant_label: meta.variant.label,
      sku: meta.variant.sku,
      image_url: meta.variant.imageUrl ?? meta.product.imageUrlsJson?.[0] ?? null,
      unit_price_paise: meta.variant.salePricePaise,
      quantity: cappedQty,
      max_available: maxStock,
      is_export_eligible: meta.product.isExportEligible,
      is_made_to_order: meta.variant.isMadeToOrder,
      made_to_order_dispatch_days: meta.variant.madeToOrderDispatchDays,
    });
  }

  const inCartIds = new Set(hydratedItems.map((i) => i.variant_id));
  const upsells = trialRows
    .filter(
      (t) =>
        !inCartIds.has(t.variant.id) &&
        isProductOrderableBySeason(t.product, todayIst) &&
        (stockByVariant.get(t.variant.id) ?? 0) > 0,
    )
    .slice(0, 2)
    .map((t) => ({
      variant_id: t.variant.id,
      product_slug: t.product.slug,
      title: t.product.title,
      variant_label: t.variant.label,
      sku: t.variant.sku,
      image_url: t.variant.imageUrl ?? t.product.imageUrlsJson?.[0] ?? null,
      unit_price_paise: t.variant.salePricePaise,
      max_available: stockByVariant.get(t.variant.id) ?? 0,
      is_export_eligible: t.product.isExportEligible,
      is_made_to_order: t.variant.isMadeToOrder,
      made_to_order_dispatch_days: t.variant.madeToOrderDispatchDays,
    }));

  return {
    items: hydratedItems,
    upsells,
    subtotal_paise: subtotalPaise,
    destination_country_code: country,
    pincode: cartRow?.pincode ?? null,
    coupon_code: cartRow?.couponCode ?? null,
  };
}

function attachCartCookie(res: NextResponse, signedValue: string | null) {
  if (!signedValue) return res;
  res.cookies.set(GUEST_CART_COOKIE, signedValue, {
    httpOnly: true,
    secure: isProdRuntime(),
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}

export async function GET() {
  try {
    const owner = await resolveCartOwner();
    const db = getDb();
    const [cart] = await db
      .select()
      .from(schema.carts)
      .where(
        owner.userId
          ? eq(schema.carts.userId, owner.userId)
          : eq(schema.carts.guestToken, owner.guestToken!),
      )
      .limit(1);

    const payload = await hydrateCartPayload(cart ?? null);
    return attachCartCookie(NextResponse.json(payload), owner.setCookie);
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

    const [existing] = await db
      .select()
      .from(schema.carts)
      .where(
        owner.userId
          ? eq(schema.carts.userId, owner.userId)
          : eq(schema.carts.guestToken, owner.guestToken!),
      )
      .limit(1);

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
            items[idx] = { variant_id: targetVariantId, quantity: Math.min(50, items[idx]!.quantity + delta) };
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

    if (existing) {
      await db
        .update(schema.carts)
        .set({
          itemsJson: items,
          destinationCountryCode: country,
          pincode,
          couponCode,
          updatedAt: new Date(),
        })
        .where(eq(schema.carts.id, existing.id));
    } else {
      await db.insert(schema.carts).values({
        userId: owner.userId,
        guestToken: owner.guestToken,
        itemsJson: items,
        destinationCountryCode: country,
        pincode,
        couponCode,
      });
    }

    const hydrated = await hydrateCartPayload({
      itemsJson: items,
      destinationCountryCode: country,
      pincode,
      couponCode,
    });

    return attachCartCookie(NextResponse.json(hydrated), owner.setCookie);
  } catch {
    return NextResponse.json({ error: 'Unable to update cart' }, { status: 503 });
  }
}
