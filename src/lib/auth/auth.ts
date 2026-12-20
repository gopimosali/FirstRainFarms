import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { phoneNumber } from 'better-auth/plugins';
import { getDb, schema } from '@/lib/db';
import { buildSyntheticPhoneEmail, normalizeIndianPhoneE164 } from './email-guard';

let authInstance: ReturnType<typeof createAuth> | undefined;

function createAuth() {
  const db = getDb();

  return betterAuth({
    baseURL: process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
    secret: process.env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
      },
    }),
    user: {
      fields: {
        email: 'email',
        emailVerified: 'emailVerified',
        name: 'name',
        image: 'image',
        createdAt: 'createdAt',
        updatedAt: 'updatedAt',
      },
      additionalFields: {
        emailIsSynthetic: { type: 'boolean', defaultValue: false },
        vendorId: { type: 'string', required: false },
        status: { type: 'string', defaultValue: 'ACTIVE' },
        marketingOptIn: { type: 'boolean', defaultValue: false },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days rolling for CUSTOMER (Admin/Vendor checked fresh in DB)
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: false, // Always validate live DB session so revocations cut access immediately
      },
    },
    socialProviders:
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: process.env.GOOGLE_CLIENT_ID,
              clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {},
    plugins: [
      phoneNumber({
        otpLength: 6,
        expiresIn: 300, // 5-minute OTP TTL
        allowedAttempts: 5,
        sendOTP: async ({ phoneNumber: rawPhone, code }) => {
          const phoneE164 = normalizeIndianPhoneE164(rawPhone);
          // Phase 1: Dispatch via Meta WhatsApp Cloud API (Authentication template) with MSG91 SMS fallback
          if (process.env.NODE_ENV !== 'production') {
            console.info(`[DEV OTP] ${phoneE164}: ${code}`);
            return;
          }
          // Production Meta WhatsApp Cloud API call wired in src/lib/notifications/whatsapp.ts
          throw new Error('WHATSAPP_OTP_PROVIDER_NOT_CONFIGURED');
        },
        signUpOnVerification: {
          getTempEmail: (phone) => buildSyntheticPhoneEmail(normalizeIndianPhoneE164(phone)),
          getTempName: () => 'First Rain Customer',
        },
      }),
    ],
    advanced: {
      database: {
        generateId: false, // PostgreSQL gen_random_uuid()
      },
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      },
    },
  });
}

export function getAuth() {
  if (!authInstance) {
    authInstance = createAuth();
  }
  return authInstance;
}
