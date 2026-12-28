import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { getEnv, isProdRuntime } from '@/lib/env';

let cachedRedis: Redis | null | undefined;

export function getRedisClient(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;
  const env = getEnv();
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  if (!url || !token) {
    cachedRedis = null;
    return null;
  }
  cachedRedis = new Redis({ url, token });
  return cachedRedis;
}

export function extractSubnet24(ip: string): string {
  const clean = ip.trim();
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (clean.includes(':')) {
    return `${clean.split(':').slice(0, 4).join(':')}::/64`;
  }
  return 'unknown-subnet';
}

export interface RateLimitResult {
  allowed: boolean;
  unavailable?: boolean;
  reason?: string;
  remaining?: number;
  resetMs?: number;
}

export function resetRedisCacheForTests() {
  cachedRedis = undefined;
}

export async function checkSlidingLimit(input: {
  prefix: string;
  identifier: string;
  requests: number;
  window: `${number} s` | `${number} m` | `${number} h` | `${number} d`;
  /** Defaults to false (strict fail-closed in production). Only liveness probes like /api/health may opt in. */
  failOpen?: boolean;
}): Promise<RateLimitResult> {
  const redis = getRedisClient();
  if (!redis) {
    // Fail-closed in production runtime so missing Upstash credentials never bypass abuse controls
    if (isProdRuntime() && !input.failOpen) {
      return {
        allowed: false,
        unavailable: true,
        reason: 'RATE_LIMITER_UNAVAILABLE',
      };
    }
    return { allowed: true, unavailable: isProdRuntime() };
  }
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(input.requests, input.window),
    prefix: `frf:rl:${input.prefix}`,
  });
  const res = await limiter.limit(input.identifier);
  return {
    allowed: res.success,
    remaining: res.remaining,
    resetMs: res.reset,
    reason: res.success ? undefined : `RATE_LIMITED:${input.prefix}`,
  };
}

/**
 * Multi-layer OTP pumping & SMS-toll fraud guard:
 * - Per phone: 3 / 15m
 * - Per IP: 10 / 15m
 * - Per /24 subnet: 25 / 15m
 * - Global daily cap: 500 / 24h
 */
export async function enforceOtpSendRateLimits(input: {
  phoneE164: string;
  ip: string;
}): Promise<RateLimitResult> {
  const checks = await Promise.all([
    checkSlidingLimit({ prefix: 'otp:phone', identifier: input.phoneE164, requests: 3, window: '15 m' }),
    checkSlidingLimit({ prefix: 'otp:ip', identifier: input.ip, requests: 10, window: '15 m' }),
    checkSlidingLimit({
      prefix: 'otp:subnet',
      identifier: extractSubnet24(input.ip),
      requests: 25,
      window: '15 m',
    }),
    checkSlidingLimit({ prefix: 'otp:global', identifier: 'all', requests: 500, window: '1 d' }),
  ]);

  const failed = checks.find((c) => !c.allowed);
  return failed ?? { allowed: true };
}

/**
 * Brute-force guard on OTP verification attempts:
 * - Per phone: 5 / 15m
 * - Per IP: 15 / 15m
 * - Per /24 subnet: 40 / 15m
 */
export async function enforceOtpVerifyRateLimits(input: {
  phoneE164: string;
  ip: string;
}): Promise<RateLimitResult> {
  const checks = await Promise.all([
    checkSlidingLimit({ prefix: 'otp:verify:phone', identifier: input.phoneE164, requests: 5, window: '15 m' }),
    checkSlidingLimit({ prefix: 'otp:verify:ip', identifier: input.ip, requests: 15, window: '15 m' }),
    checkSlidingLimit({
      prefix: 'otp:verify:subnet',
      identifier: extractSubnet24(input.ip),
      requests: 40,
      window: '15 m',
    }),
  ]);

  const failed = checks.find((c) => !c.allowed);
  return failed ?? { allowed: true };
}

/**
 * Multi-layer Email OTP abuse guard:
 * - Per email: 3 / 15m
 * - Per IP: 10 / 15m
 * - Per /24 subnet: 25 / 15m
 * - Global daily cap: 500 / 24h
 */
export async function enforceEmailOtpSendRateLimits(input: {
  email: string;
  ip: string;
}): Promise<RateLimitResult> {
  const normalized = input.email.trim().toLowerCase();
  const checks = await Promise.all([
    checkSlidingLimit({ prefix: 'otp:email:addr', identifier: normalized, requests: 3, window: '15 m' }),
    checkSlidingLimit({ prefix: 'otp:email:ip', identifier: input.ip, requests: 10, window: '15 m' }),
    checkSlidingLimit({
      prefix: 'otp:email:subnet',
      identifier: extractSubnet24(input.ip),
      requests: 25,
      window: '15 m',
    }),
    checkSlidingLimit({ prefix: 'otp:email:global', identifier: 'all', requests: 500, window: '1 d' }),
  ]);

  const failed = checks.find((c) => !c.allowed);
  return failed ?? { allowed: true };
}

/**
 * Brute-force guard on Email OTP verification attempts:
 * - Per email: 5 / 15m
 * - Per IP: 15 / 15m
 * - Per /24 subnet: 40 / 15m
 */
export async function enforceEmailOtpVerifyRateLimits(input: {
  email: string;
  ip: string;
}): Promise<RateLimitResult> {
  const normalized = input.email.trim().toLowerCase();
  const checks = await Promise.all([
    checkSlidingLimit({ prefix: 'otp:email:verify:addr', identifier: normalized, requests: 5, window: '15 m' }),
    checkSlidingLimit({ prefix: 'otp:email:verify:ip', identifier: input.ip, requests: 15, window: '15 m' }),
    checkSlidingLimit({
      prefix: 'otp:email:verify:subnet',
      identifier: extractSubnet24(input.ip),
      requests: 40,
      window: '15 m',
    }),
  ]);

  const failed = checks.find((c) => !c.allowed);
  return failed ?? { allowed: true };
}

/**
 * Verifies a Cloudflare Turnstile response token server-side.
 * Required in production on OTP send and public form abuse surfaces.
 */
export async function verifyTurnstileToken(input: {
  token: string | null | undefined;
  remoteIp?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const env = getEnv();
  if (!env.TURNSTILE_SECRET_KEY) {
    if (isProdRuntime()) {
      return { ok: false, error: 'TURNSTILE_NOT_CONFIGURED' };
    }
    return { ok: true };
  }

  if (!input.token || input.token.trim().length < 10) {
    return { ok: false, error: 'TURNSTILE_TOKEN_REQUIRED' };
  }

  const form = new URLSearchParams({
    secret: env.TURNSTILE_SECRET_KEY,
    response: input.token,
  });
  if (input.remoteIp) form.set('remoteip', input.remoteIp);

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return { ok: false, error: 'TURNSTILE_VERIFY_HTTP_ERROR' };

  const json = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
  if (!json.success) {
    return { ok: false, error: json['error-codes']?.join(',') || 'TURNSTILE_REJECTED' };
  }
  return { ok: true };
}

/**
 * Better Auth secondaryStorage adapter backed by Upstash Redis
 * so serverless rate-limiting & short-lived verification caches persist across Vercel invocations.
 */
export function buildBetterAuthSecondaryStorage() {
  const redis = getRedisClient();
  if (!redis) return undefined;
  return {
    get: async (key: string) => {
      const val = await redis.get<unknown>(`frf:ba:${key}`);
      if (val === null || val === undefined) return null;
      return typeof val === 'string' ? val : JSON.stringify(val);
    },
    set: async (key: string, value: string, ttl?: number) => {
      if (ttl && ttl > 0) {
        await redis.set(`frf:ba:${key}`, value, { ex: ttl });
      } else {
        await redis.set(`frf:ba:${key}`, value);
      }
    },
    delete: async (key: string) => {
      await redis.del(`frf:ba:${key}`);
    },
    getAndDelete: async (key: string) => {
      const val = await redis.get<unknown>(`frf:ba:${key}`);
      if (val !== null && val !== undefined) {
        await redis.del(`frf:ba:${key}`);
        return typeof val === 'string' ? val : JSON.stringify(val);
      }
      return null;
    },
    increment: async (key: string, ttl?: number) => {
      const count = await redis.incr(`frf:ba:${key}`);
      if (count === 1 && ttl && ttl > 0) {
        await redis.expire(`frf:ba:${key}`, ttl);
      }
      return count;
    },
  };
}
