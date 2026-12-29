import crypto from 'node:crypto';
import { z } from 'zod';
import { type CartItemJson } from '@/lib/db/schema/orders';
import { getRedisClient } from '@/lib/security/rate-limit';

export const SHARED_CART_REDIS_PREFIX = 'frf:shared_cart:';
export const SHARED_CART_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days in Redis cache only
export const SHARED_CART_TTL_DAYS = 7;

const SHARED_CART_CODE_RE = /^[A-Za-z0-9_-]{6,32}$/;

export const sharedCartSnapshotSchema = z.object({
  items: z
    .array(
      z.object({
        variant_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1)
    .max(30),
  destination_country_code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .default('IN'),
  created_at: z.string(),
});

export type SharedCartSnapshot = z.infer<typeof sharedCartSnapshotSchema>;

export function isValidSharedCartCode(code: string): boolean {
  return SHARED_CART_CODE_RE.test(code.trim());
}

export function generateSharedCartCode(): string {
  return crypto.randomBytes(8).toString('base64url');
}

export function normalizeSharedCartItems(items: CartItemJson[]): CartItemJson[] {
  const seen = new Map<string, number>();
  const order: string[] = [];
  for (const item of items) {
    if (!item.variant_id || item.quantity <= 0) continue;
    if (!seen.has(item.variant_id)) {
      order.push(item.variant_id);
      seen.set(item.variant_id, Math.min(50, Math.max(1, Math.floor(item.quantity))));
    } else {
      seen.set(
        item.variant_id,
        Math.min(50, (seen.get(item.variant_id) ?? 0) + Math.floor(item.quantity)),
      );
    }
  }
  return order.slice(0, 30).map((variant_id) => ({
    variant_id,
    quantity: seen.get(variant_id) ?? 1,
  }));
}

/**
 * Persists a shareable cart snapshot strictly in Upstash Redis (zero DB writes,
 * zero prices, zero PII). Prices and stock are always recomputed live from Postgres
 * when the link is opened.
 */
export async function saveSharedCartSnapshot(input: {
  items: CartItemJson[];
  destinationCountryCode?: string;
}): Promise<{ ok: true; code: string; snapshot: SharedCartSnapshot } | { ok: false; error: string; status: number }> {
  const redis = getRedisClient();
  if (!redis) {
    return {
      ok: false,
      error: 'Shared cart links require Redis cache and are temporarily unavailable.',
      status: 503,
    };
  }

  const normalizedItems = normalizeSharedCartItems(input.items);
  if (normalizedItems.length === 0) {
    return {
      ok: false,
      error: 'Add at least one item to your cart before sharing.',
      status: 400,
    };
  }

  const parsed = sharedCartSnapshotSchema.safeParse({
    items: normalizedItems,
    destination_country_code: input.destinationCountryCode ?? 'IN',
    created_at: new Date().toISOString(),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: 'Invalid cart items to share.',
      status: 400,
    };
  }

  const code = generateSharedCartCode();
  const key = `${SHARED_CART_REDIS_PREFIX}${code}`;
  try {
    await redis.set(key, JSON.stringify(parsed.data), { ex: SHARED_CART_TTL_SECONDS });
  } catch (err) {
    console.error('[shared-cart] redis.set failed:', err);
    return {
      ok: false,
      error: 'Shared cart links are temporarily unavailable. Please try again shortly.',
      status: 503,
    };
  }

  return { ok: true, code, snapshot: parsed.data };
}

/**
 * Loads a shareable cart snapshot strictly from Upstash Redis.
 */
export async function loadSharedCartSnapshot(
  rawCode: string,
): Promise<{ ok: true; snapshot: SharedCartSnapshot } | { ok: false; error: string; status: number }> {
  const code = rawCode.trim();
  if (!isValidSharedCartCode(code)) {
    return { ok: false, error: 'Invalid shared cart link.', status: 400 };
  }

  const redis = getRedisClient();
  if (!redis) {
    return {
      ok: false,
      error: 'Shared cart links are temporarily unavailable.',
      status: 503,
    };
  }

  let raw: SharedCartSnapshot | string | null;
  try {
    raw = await redis.get<SharedCartSnapshot | string>(`${SHARED_CART_REDIS_PREFIX}${code}`);
  } catch (err) {
    console.error('[shared-cart] redis.get failed:', err);
    return {
      ok: false,
      error: 'Shared cart links are temporarily unavailable. Please try again shortly.',
      status: 503,
    };
  }
  if (!raw) {
    return {
      ok: false,
      error: 'This shared cart link has expired or does not exist.',
      status: 404,
    };
  }

  let candidate: unknown = raw;
  if (typeof raw === 'string') {
    try {
      candidate = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'This shared cart link is no longer valid.', status: 404 };
    }
  }

  const parsed = sharedCartSnapshotSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: 'This shared cart link is no longer valid.', status: 404 };
  }

  return { ok: true, snapshot: parsed.data };
}
