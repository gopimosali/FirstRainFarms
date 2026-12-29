import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  attachCartCookies,
  hydrateCartPayload,
  loadOrMergeActiveCart,
  resolveCartOwner,
} from '@/lib/cart/server';
import {
  saveSharedCartSnapshot,
  SHARED_CART_TTL_DAYS,
} from '@/lib/cart/shared-cart';
import { getEnv, isProdRuntime } from '@/lib/env';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const createShareSchema = z
  .object({
    destination_country_code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/)
      .optional(),
  })
  .optional();

/**
 * Creates a Redis-only 7-day shareable cart link from the caller's current cart session.
 * Stores ONLY `{ items: [{ variant_id, quantity }], destination_country_code, created_at }`
 * in Upstash Redis (zero DB tables, zero cached prices, zero PII).
 */
export async function POST(request: Request) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  const rl = await checkSlidingLimit({
    prefix: 'cart:share:create',
    identifier: ip,
    requests: 20,
    window: '15 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: rl.unavailable
          ? 'Cart sharing is temporarily unavailable.'
          : 'Too many share links created. Please wait a few minutes.',
      },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const rawBody = await request.json().catch(() => undefined);
  const parsed = createShareSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Invalid share request.' }, { status: 400 });
  }

  const owner = await resolveCartOwner({ createGuestIfMissing: false });
  const cart = await loadOrMergeActiveCart(owner);

  if (!cart || !Array.isArray(cart.itemsJson) || cart.itemsJson.length === 0) {
    return NextResponse.json(
      { ok: false, error: 'Your cart is empty. Add items before sharing.' },
      { status: 400 },
    );
  }

  // Hydrate against live DB so we only share currently valid, orderable items
  const countryCode =
    parsed.data?.destination_country_code ?? cart.destinationCountryCode ?? 'IN';
  const hydrated = await hydrateCartPayload(
    {
      itemsJson: cart.itemsJson,
      destinationCountryCode: countryCode,
      pincode: cart.pincode,
      couponCode: null,
    },
    { includeUpsells: false },
  );

  if (hydrated.items.length === 0) {
    return NextResponse.json(
      { ok: false, error: 'No currently available items in your cart to share.' },
      { status: 422 },
    );
  }

  const saved = await saveSharedCartSnapshot({
    items: hydrated.items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })),
    destinationCountryCode: countryCode,
  });

  if (!saved.ok) {
    return NextResponse.json({ ok: false, error: saved.error }, { status: saved.status });
  }

  const env = getEnv();
  const configuredOrigin = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  const reqOrigin = request.headers.get('origin')?.replace(/\/$/, '') ?? '';
  // Never reflect arbitrary untrusted Origin headers (prevents phishing URL injection)
  const allowDevOrigin =
    !isProdRuntime() && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin);
  const origin =
    reqOrigin && (reqOrigin === configuredOrigin || allowDevOrigin) ? reqOrigin : configuredOrigin;
  const sharePath = `/cart/share/${saved.code}`;
  const shareUrl = `${origin}${sharePath}`;

  const response = NextResponse.json(
    {
      ok: true,
      code: saved.code,
      share_path: sharePath,
      share_url: shareUrl,
      expires_in_days: SHARED_CART_TTL_DAYS,
      item_count: hydrated.items.reduce((sum, item) => sum + item.quantity, 0),
    },
    { status: 201 },
  );

  return attachCartCookies(response, owner);
}
