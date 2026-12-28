import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1).optional(),
  DIRECT_URL: z.string().min(1).optional(),
  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  BETTER_AUTH_URL: z.string().url().optional(),
  GUEST_COOKIE_SECRET: z.string().min(32).optional(),
  GUEST_COOKIE_SECRET_PREVIOUS: z.string().min(32).optional(),
  BANK_ENCRYPTION_KEY: z.string().min(32).optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  // Vercel Marketplace Upstash Redis default prefix (KV_*) fallback
  KV_REST_API_URL: z.string().url().optional(),
  KV_REST_API_TOKEN: z.string().optional(),
  NEXT_PUBLIC_RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  EMAIL_PROVIDER: z.enum(['microsoft', 'resend', 'auto']).default('auto'),
  MICROSOFT_TENANT_ID: z.string().optional(),
  MICROSOFT_CLIENT_ID: z.string().optional(),
  MICROSOFT_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_MAIL_FROM: z.string().email().optional(),
  MICROSOFT_MAIL_REPLY_TO: z.string().email().optional(),
  MICROSOFT_MAIL_SAVE_TO_SENT_ITEMS: z.enum(['true', 'false']).optional(),
  OPS_ALERT_EMAIL: z.string().email().optional(),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_OTP_TEMPLATE_ID: z.string().optional(),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_PUBLIC_BUCKET: z.string().optional(),
  R2_PRIVATE_BUCKET: z.string().optional(),
  R2_PUBLIC_CDN_URL: z.string().url().optional(),
  SHIPROCKET_EMAIL: z.string().optional(),
  SHIPROCKET_PASSWORD: z.string().optional(),
  SHIPROCKET_WEBHOOK_TOKEN: z.string().optional(),
  EXPORT_IEC_CODE: z.string().optional(),
  EXPORT_LUT_NUMBER: z.string().optional(),
  INNGEST_EVENT_KEY: z.string().optional(),
  INNGEST_SIGNING_KEY: z.string().optional(),
  AUTH_DEV_OTP_LOG: z.enum(['0', '1']).optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

function isNextBuildPhase(): boolean {
  return process.env.NEXT_PHASE === 'phase-production-build';
}

export function isProdRuntime(): boolean {
  return process.env.NODE_ENV === 'production' && !isNextBuildPhase();
}

let cachedEnv: AppEnv | undefined;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;

  const cleaned = Object.fromEntries(
    Object.entries(process.env).map(([k, v]) => [k, v === '' ? undefined : v]),
  );
  const parsed = envSchema.safeParse(cleaned);

  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`INVALID_ENVIRONMENT_CONFIGURATION: ${details}`);
  }

  const env = parsed.data;

  // Fail-fast in production runtime on missing core security secrets
  if (isProdRuntime()) {
    const missing: string[] = [];
    if (!env.DATABASE_URL) missing.push('DATABASE_URL');
    if (!env.BETTER_AUTH_SECRET) missing.push('BETTER_AUTH_SECRET');
    if (!env.GUEST_COOKIE_SECRET) missing.push('GUEST_COOKIE_SECRET');
    if (missing.length > 0) {
      throw new Error(`MISSING_REQUIRED_PRODUCTION_SECRETS: ${missing.join(', ')}`);
    }
  }

  cachedEnv = env;
  return env;
}

export function getGuestCookieSecrets(): { current: string; previous?: string } {
  const env = getEnv();
  const current = env.GUEST_COOKIE_SECRET;
  if (!current) {
    if (isProdRuntime()) {
      throw new Error('GUEST_COOKIE_SECRET is required in production');
    }
    return { current: 'dev-only-insecure-guest-cookie-secret-32chars' };
  }
  return { current, previous: env.GUEST_COOKIE_SECRET_PREVIOUS };
}

export function resetEnvCacheForTests() {
  cachedEnv = undefined;
}
