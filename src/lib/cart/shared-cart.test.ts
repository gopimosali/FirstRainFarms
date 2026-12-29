import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mergeCartItems } from './server';

const V1 = '00000000-0000-4000-8000-000000000001';
const V2 = '00000000-0000-4000-8000-000000000002';

const state = vi.hoisted(() => ({
  redisStore: new Map<string, { value: string; ex?: number }>(),
  redisAvailable: true,
  redisThrow: false,
  session: null as { user: { id: string } } | null,
  existingAccountFound: false,
  rateAllowed: true,
}));

vi.mock('@/lib/security/rate-limit', () => ({
  getRedisClient: () =>
    state.redisAvailable
      ? {
          set: async (key: string, value: string, opts?: { ex?: number }) => {
            if (state.redisThrow) throw new Error('ECONNRESET');
            state.redisStore.set(key, { value, ex: opts?.ex });
            return 'OK';
          },
          get: async (key: string) => {
            if (state.redisThrow) throw new Error('ECONNRESET');
            return state.redisStore.get(key)?.value ?? null;
          },
        }
      : null,
  checkSlidingLimit: async () => ({ allowed: state.rateAllowed, unavailable: false }),
}));

vi.mock('@/lib/auth/guards', () => ({
  getFreshSessionWithPermissions: async () => state.session,
}));

vi.mock('@/lib/account/existing-account', () => ({
  findExistingAccountByContact: async () => ({
    exists: state.existingAccountFound,
    status: state.existingAccountFound ? 'ACTIVE' : null,
  }),
}));

const {
  isValidSharedCartCode,
  loadSharedCartSnapshot,
  saveSharedCartSnapshot,
  SHARED_CART_REDIS_PREFIX,
  SHARED_CART_TTL_SECONDS,
} = await import('./shared-cart');
const { POST: checkAccountRoute } = await import('@/app/api/checkout/check-account/route');

beforeEach(() => {
  state.redisStore.clear();
  state.redisAvailable = true;
  state.redisThrow = false;
  state.session = null;
  state.existingAccountFound = false;
  state.rateAllowed = true;
});

describe('Cart merge & Redis-only shared cart service', () => {
  it('merges guest and user cart items while capping quantities at 50', () => {
    const merged = mergeCartItems(
      [
        { variant_id: V1, quantity: 3 },
        { variant_id: V2, quantity: 48 },
      ],
      [
        { variant_id: V1, quantity: 2 },
        { variant_id: V2, quantity: 10 },
      ],
    );
    expect(merged).toEqual([
      { variant_id: V1, quantity: 5 },
      { variant_id: V2, quantity: 50 },
    ]);
  });

  it('saves and loads a shared cart strictly in Redis with 7-day TTL and zero prices/PII', async () => {
    const saved = await saveSharedCartSnapshot({
      items: [
        { variant_id: V1, quantity: 2 },
        { variant_id: V1, quantity: 1 },
        { variant_id: V2, quantity: 1 },
      ],
      destinationCountryCode: 'IN',
    });

    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    expect(isValidSharedCartCode(saved.code)).toBe(true);
    const redisEntry = state.redisStore.get(`${SHARED_CART_REDIS_PREFIX}${saved.code}`);
    expect(redisEntry?.ex).toBe(SHARED_CART_TTL_SECONDS);

    const loaded = await loadSharedCartSnapshot(saved.code);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.snapshot.items).toEqual([
      { variant_id: V1, quantity: 3 },
      { variant_id: V2, quantity: 1 },
    ]);
    expect(loaded.snapshot.destination_country_code).toBe('IN');
  });

  it('returns 503 when Redis is unavailable and 404/400 for missing or malformed share codes', async () => {
    state.redisAvailable = false;
    const noRedis = await saveSharedCartSnapshot({ items: [{ variant_id: V1, quantity: 1 }] });
    expect(noRedis).toMatchObject({ ok: false, status: 503 });

    state.redisAvailable = true;
    await expect(loadSharedCartSnapshot('bad!code')).resolves.toMatchObject({
      ok: false,
      status: 400,
    });
    await expect(loadSharedCartSnapshot('missing12345')).resolves.toMatchObject({
      ok: false,
      status: 404,
    });
  });

  it('degrades gracefully with 503 when Redis throws a transient network error', async () => {
    state.redisThrow = true;
    const saveRes = await saveSharedCartSnapshot({ items: [{ variant_id: V1, quantity: 1 }] });
    expect(saveRes).toMatchObject({ ok: false, status: 503 });

    const loadRes = await loadSharedCartSnapshot('validcode123');
    expect(loadRes).toMatchObject({ ok: false, status: 503 });
  });
});

describe('POST /api/checkout/check-account', () => {
  it('prompts login when guest enters an existing account email or phone, and skips when already signed in', async () => {
    state.existingAccountFound = true;
    const guestRes = await checkAccountRoute(
      new Request('http://test/api/checkout/check-account', {
        method: 'POST',
        body: JSON.stringify({ email: 'existing@gmail.com' }),
      }),
    );
    expect(guestRes.status).toBe(200);
    await expect(guestRes.json()).resolves.toEqual({
      ok: true,
      requires_login: true,
      login_url: '/login?next=/checkout',
    });

    // Already signed-in user never gets prompted to log in again
    state.session = { user: { id: 'user-1' } };
    const signedInRes = await checkAccountRoute(
      new Request('http://test/api/checkout/check-account', {
        method: 'POST',
        body: JSON.stringify({ email: 'existing@gmail.com' }),
      }),
    );
    expect(signedInRes.status).toBe(200);
    await expect(signedInRes.json()).resolves.toEqual({
      ok: true,
      requires_login: false,
    });
  });
});
