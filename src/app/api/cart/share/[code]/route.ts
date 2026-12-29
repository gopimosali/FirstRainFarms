import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  attachCartCookies,
  hydrateCartPayload,
  loadOrMergeActiveCart,
  mergeCartItems,
  resolveCartOwner,
  saveActiveCartRow,
} from '@/lib/cart/server';
import { loadSharedCartSnapshot } from '@/lib/cart/shared-cart';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const applyShareSchema = z
  .object({
    mode: z.enum(['replace', 'merge']).default('replace'),
  })
  .optional();

/**
 * Preview a Redis-cached shared cart with LIVE prices & stock hydrated from PostgreSQL.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  const rl = await checkSlidingLimit({
    prefix: 'cart:share:preview',
    identifier: ip,
    requests: 60,
    window: '15 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: rl.unavailable
          ? 'Shared cart service is temporarily unavailable.'
          : 'Too many requests. Please wait a moment.',
      },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const { code } = await context.params;
  const loaded = await loadSharedCartSnapshot(code);
  if (!loaded.ok) {
    return NextResponse.json({ ok: false, error: loaded.error }, { status: loaded.status });
  }

  const hydrated = await hydrateCartPayload(
    {
      itemsJson: loaded.snapshot.items,
      destinationCountryCode: loaded.snapshot.destination_country_code,
      pincode: null,
      couponCode: null,
    },
    { includeUpsells: false },
  );

  const unavailableCount = Math.max(0, loaded.snapshot.items.length - hydrated.items.length);

  return NextResponse.json({
    ok: true,
    code: code.trim(),
    items: hydrated.items,
    unavailable_count: unavailableCount,
    subtotal_paise: hydrated.subtotal_paise,
    destination_country_code: hydrated.destination_country_code,
    created_at: loaded.snapshot.created_at,
  });
}

/**
 * Loads a Redis-cached shared cart into the visitor's active server cart session
 * (`replace` or `merge`), persisting under their user account or signed `frf_guest_cart` cookie.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  const rl = await checkSlidingLimit({
    prefix: 'cart:share:apply',
    identifier: ip,
    requests: 30,
    window: '15 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: rl.unavailable
          ? 'Cart service is temporarily unavailable.'
          : 'Too many requests. Please wait a moment.',
      },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const { code } = await context.params;
  const loaded = await loadSharedCartSnapshot(code);
  if (!loaded.ok) {
    return NextResponse.json({ ok: false, error: loaded.error }, { status: loaded.status });
  }

  const rawBody = await request.json().catch(() => undefined);
  const parsed = applyShareSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Invalid mode.' }, { status: 400 });
  }
  const mode = parsed.data?.mode ?? 'replace';

  // Validate live stock & seasonal eligibility before writing into the caller's cart
  const liveShared = await hydrateCartPayload(
    {
      itemsJson: loaded.snapshot.items,
      destinationCountryCode: loaded.snapshot.destination_country_code,
      pincode: null,
      couponCode: null,
    },
    { includeUpsells: false },
  );

  if (liveShared.items.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        error: 'The items in this shared cart are currently out of stock or outside their harvest season.',
      },
      { status: 422 },
    );
  }

  const incomingItems = liveShared.items.map((i) => ({
    variant_id: i.variant_id,
    quantity: i.quantity,
  }));

  const owner = await resolveCartOwner({ createGuestIfMissing: true });
  const existing = await loadOrMergeActiveCart(owner);
  const nextItems =
    mode === 'merge'
      ? mergeCartItems(existing?.itemsJson ?? [], incomingItems)
      : incomingItems;

  const nextCountry =
    mode === 'replace'
      ? loaded.snapshot.destination_country_code
      : existing?.destinationCountryCode || loaded.snapshot.destination_country_code;

  const nextCoupon = mode === 'replace' ? null : (existing?.couponCode ?? null);

  await saveActiveCartRow(owner, existing, {
    itemsJson: nextItems,
    destinationCountryCode: nextCountry,
    pincode: existing?.pincode ?? null,
    couponCode: nextCoupon,
  });

  const hydrated = await hydrateCartPayload({
    itemsJson: nextItems,
    destinationCountryCode: nextCountry,
    pincode: existing?.pincode ?? null,
    couponCode: nextCoupon,
  });

  return attachCartCookies(
    NextResponse.json({
      ok: true,
      mode,
      applied_count: incomingItems.reduce((sum, i) => sum + i.quantity, 0),
      ...hydrated,
    }),
    owner,
  );
}
