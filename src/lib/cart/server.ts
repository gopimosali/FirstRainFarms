import crypto from 'node:crypto';
import { and, asc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  getFreshSessionWithPermissions,
  signGuestCookieValue,
  verifyGuestCookieValue,
} from '@/lib/auth/guards';
import { isProductOrderableBySeason } from '@/lib/catalog/seasonal';
import { remainingMadeToOrderCapacity } from '@/lib/checkout/made-to-order-rules';
import { getDb, schema } from '@/lib/db';
import { type CartItemJson } from '@/lib/db/schema/orders';
import { getGuestCookieSecrets, isProdRuntime } from '@/lib/env';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const GUEST_CART_COOKIE = 'frf_guest_cart';

export interface ResolvedCartOwner {
  userId: string | null;
  guestToken: string | null;
  mergeGuestToken: string | null;
  setCookie: string | null;
  clearGuestCookie: boolean;
}

export interface HydratedCartItem {
  variant_id: string;
  product_slug: string;
  title: string;
  variant_label: string;
  sku: string;
  image_url: string | null;
  unit_price_paise: number;
  quantity: number;
  max_available: number;
  is_export_eligible: boolean;
  is_made_to_order: boolean;
  made_to_order_dispatch_days: number;
}

export interface HydratedCartPayload {
  items: HydratedCartItem[];
  upsells: Array<Omit<HydratedCartItem, 'quantity'>>;
  subtotal_paise: number;
  destination_country_code: string;
  pincode: string | null;
  coupon_code: string | null;
}

/**
 * Merges two cart item lists, summing quantities per variant (capped at 50).
 */
export function mergeCartItems(
  base: CartItemJson[],
  incoming: CartItemJson[],
): CartItemJson[] {
  const byVariant = new Map<string, number>();
  const order: string[] = [];

  for (const item of [...base, ...incoming]) {
    if (!item.variant_id || item.quantity <= 0) continue;
    if (!byVariant.has(item.variant_id)) {
      order.push(item.variant_id);
      byVariant.set(item.variant_id, Math.min(50, Math.max(1, Math.floor(item.quantity))));
    } else {
      byVariant.set(
        item.variant_id,
        Math.min(50, (byVariant.get(item.variant_id) ?? 0) + Math.floor(item.quantity)),
      );
    }
  }

  return order.slice(0, 30).map((variant_id) => ({
    variant_id,
    quantity: byVariant.get(variant_id) ?? 1,
  }));
}

export async function resolveCartOwner(options?: {
  createGuestIfMissing?: boolean;
}): Promise<ResolvedCartOwner> {
  const createGuest = options?.createGuestIfMissing ?? true;
  const [session, cookieStore] = await Promise.all([
    getFreshSessionWithPermissions().catch(() => null),
    cookies(),
  ]);
  const secrets = getGuestCookieSecrets();
  const rawGuest = cookieStore.get(GUEST_CART_COOKIE)?.value;
  const verifiedGuest = rawGuest ? verifyGuestCookieValue(rawGuest, secrets) : null;

  if (session?.user?.id) {
    return {
      userId: session.user.id,
      guestToken: null,
      mergeGuestToken: verifiedGuest,
      setCookie: null,
      clearGuestCookie: Boolean(rawGuest),
    };
  }

  if (verifiedGuest) {
    return {
      userId: null,
      guestToken: verifiedGuest,
      mergeGuestToken: null,
      setCookie: null,
      clearGuestCookie: false,
    };
  }

  if (!createGuest) {
    return {
      userId: null,
      guestToken: null,
      mergeGuestToken: null,
      setCookie: null,
      clearGuestCookie: false,
    };
  }

  const freshToken = crypto.randomBytes(24).toString('base64url');
  const signed = signGuestCookieValue(freshToken, secrets.current, {
    ttlSeconds: 60 * 60 * 24 * 30,
  });
  return {
    userId: null,
    guestToken: freshToken,
    mergeGuestToken: null,
    setCookie: signed,
    clearGuestCookie: false,
  };
}

/**
 * Loads the active cart row for the caller. If an authenticated user still holds
 * a pre-login `frf_guest_cart` cookie, atomically claims & deletes the guest cart
 * inside a transaction and merges its items into their user cart so concurrent
 * post-login requests can never double-merge quantities or collide on `user_id`.
 */
export async function loadOrMergeActiveCart(
  owner: ResolvedCartOwner,
): Promise<typeof schema.carts.$inferSelect | null> {
  const db = getDb();

  if (owner.userId) {
    const userId = owner.userId;

    if (owner.mergeGuestToken) {
      const mergeToken = owner.mergeGuestToken;
      return db.transaction(async (tx) => {
        // Lock the user row to serialize concurrent post-login cart merges cleanly
        await tx.execute(sql`SELECT id FROM public.users WHERE id = ${userId} FOR UPDATE`);

        // Atomically claim & remove the guest cart row so only ONE request ever merges it
        const [claimedGuest] = await tx
          .delete(schema.carts)
          .where(eq(schema.carts.guestToken, mergeToken))
          .returning();

        const [userCart] = await tx
          .select()
          .from(schema.carts)
          .where(eq(schema.carts.userId, userId))
          .limit(1);

        const guestItems =
          claimedGuest && Array.isArray(claimedGuest.itemsJson) ? claimedGuest.itemsJson : [];

        if (!claimedGuest || guestItems.length === 0) {
          return userCart ?? null;
        }

        const mergedItems = mergeCartItems(userCart?.itemsJson ?? [], guestItems);
        const mergedCountry =
          userCart?.destinationCountryCode && userCart.destinationCountryCode !== 'IN'
            ? userCart.destinationCountryCode
            : claimedGuest.destinationCountryCode || 'IN';
        const mergedPincode = userCart?.pincode ?? claimedGuest.pincode ?? null;
        const mergedCoupon = userCart?.couponCode ?? claimedGuest.couponCode ?? null;
        const now = new Date();

        if (userCart) {
          const [updated] = await tx
            .update(schema.carts)
            .set({
              itemsJson: mergedItems,
              destinationCountryCode: mergedCountry,
              pincode: mergedPincode,
              couponCode: mergedCoupon,
              updatedAt: now,
            })
            .where(eq(schema.carts.id, userCart.id))
            .returning();
          return updated ?? userCart;
        }

        const [inserted] = await tx
          .insert(schema.carts)
          .values({
            userId,
            guestToken: null,
            itemsJson: mergedItems,
            destinationCountryCode: mergedCountry,
            pincode: mergedPincode,
            couponCode: mergedCoupon,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: schema.carts.userId,
            set: {
              itemsJson: mergedItems,
              destinationCountryCode: mergedCountry,
              pincode: mergedPincode,
              couponCode: mergedCoupon,
              updatedAt: now,
            },
          })
          .returning();
        return inserted ?? null;
      });
    }

    const [userCart] = await db
      .select()
      .from(schema.carts)
      .where(eq(schema.carts.userId, userId))
      .limit(1);
    return userCart ?? null;
  }

  if (!owner.guestToken) return null;

  const [guestCart] = await db
    .select()
    .from(schema.carts)
    .where(eq(schema.carts.guestToken, owner.guestToken))
    .limit(1);

  return guestCart ?? null;
}

export async function saveActiveCartRow(
  owner: ResolvedCartOwner,
  existing: typeof schema.carts.$inferSelect | null,
  next: {
    itemsJson: CartItemJson[];
    destinationCountryCode: string;
    pincode: string | null;
    couponCode: string | null;
  },
): Promise<void> {
  const db = getDb();
  const now = new Date();

  if (existing) {
    await db
      .update(schema.carts)
      .set({
        itemsJson: next.itemsJson,
        destinationCountryCode: next.destinationCountryCode,
        pincode: next.pincode,
        couponCode: next.couponCode,
        updatedAt: now,
      })
      .where(eq(schema.carts.id, existing.id));
    return;
  }

  if (owner.userId) {
    await db
      .insert(schema.carts)
      .values({
        userId: owner.userId,
        guestToken: null,
        itemsJson: next.itemsJson,
        destinationCountryCode: next.destinationCountryCode,
        pincode: next.pincode,
        couponCode: next.couponCode,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: schema.carts.userId,
        set: {
          itemsJson: next.itemsJson,
          destinationCountryCode: next.destinationCountryCode,
          pincode: next.pincode,
          couponCode: next.couponCode,
          updatedAt: now,
        },
      });
    return;
  }

  if (owner.guestToken) {
    await db
      .insert(schema.carts)
      .values({
        userId: null,
        guestToken: owner.guestToken,
        itemsJson: next.itemsJson,
        destinationCountryCode: next.destinationCountryCode,
        pincode: next.pincode,
        couponCode: next.couponCode,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: schema.carts.guestToken,
        set: {
          itemsJson: next.itemsJson,
          destinationCountryCode: next.destinationCountryCode,
          pincode: next.pincode,
          couponCode: next.couponCode,
          updatedAt: now,
        },
      });
  }
}

export async function hydrateCartPayload(
  cartRow: {
    itemsJson: CartItemJson[];
    destinationCountryCode: string;
    pincode: string | null;
    couponCode: string | null;
  } | null,
  options?: { includeUpsells?: boolean },
): Promise<HydratedCartPayload> {
  const db = getDb();
  const todayIst = getTodayIstIso();
  const rawItems = cartRow?.itemsJson ?? [];
  const country = cartRow?.destinationCountryCode ?? 'IN';
  const isExport = country !== 'IN';
  const includeUpsells = options?.includeUpsells ?? true;

  const trialRows = includeUpsells
    ? await db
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
        .limit(3)
    : [];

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

  const [variants, batches, mtoWindows] = await Promise.all([
    db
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
      ),
    db
      .select()
      .from(schema.productBatches)
      .where(
        and(
          inArray(schema.productBatches.variantId, variantIds),
          eq(schema.productBatches.status, 'ACTIVE'),
          gt(schema.productBatches.expiryDate, todayIst),
          sql`(on_hand - reserved) > 0`,
        ),
      ),
    db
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
      ),
  ]);

  const mtoAvailableByVariant = new Map(
    mtoWindows.map((window) => [window.variantId, remainingMadeToOrderCapacity(window)]),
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

  const hydratedItems: HydratedCartItem[] = [];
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

export function attachCartCookies(res: NextResponse, owner: ResolvedCartOwner): NextResponse {
  if (owner.setCookie) {
    res.cookies.set(GUEST_CART_COOKIE, owner.setCookie, {
      httpOnly: true,
      secure: isProdRuntime(),
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });
  } else if (owner.clearGuestCookie) {
    res.cookies.set(GUEST_CART_COOKIE, '', {
      httpOnly: true,
      secure: isProdRuntime(),
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  }
  return res;
}
