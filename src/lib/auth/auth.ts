import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { phoneNumber } from 'better-auth/plugins';
import { getDb, schema } from '@/lib/db';
import { getEnv, isProdRuntime } from '@/lib/env';
import { dispatchPhoneOtp } from '@/lib/notifications/otp';
import { buildBetterAuthSecondaryStorage } from '@/lib/security/rate-limit';
import {
  buildSyntheticPhoneEmail,
  isSyntheticPhoneEmail,
  normalizeIndianPhoneE164,
} from './email-guard';

let authInstance: ReturnType<typeof createAuth> | undefined;

export const PROTECTED_USER_FIELDS = [
  'emailIsSynthetic',
  'vendorId',
  'status',
  'marketingOptIn',
  'twoFactorEnabled',
] as const;

export function getAuthUserAdditionalFieldsConfig() {
  return {
    emailIsSynthetic: { type: 'boolean' as const, defaultValue: false, input: false },
    vendorId: { type: 'string' as const, required: false, input: false },
    status: { type: 'string' as const, defaultValue: 'ACTIVE', input: false },
    marketingOptIn: { type: 'boolean' as const, defaultValue: false, input: false },
    twoFactorEnabled: { type: 'boolean' as const, defaultValue: false, input: false },
  };
}

function createAuth() {
  const env = getEnv();
  const db = getDb();
  const secondaryStorage = buildBetterAuthSecondaryStorage();
  const baseURL = env.BETTER_AUTH_URL ?? env.NEXT_PUBLIC_APP_URL;

  return betterAuth({
    baseURL,
    onAPIError: {
      errorURL: '/login',
    },
    trustedOrigins: [
      'http://localhost:3000',
      'https://firstrainfarms.com',
      'https://www.firstrainfarms.com',
    ],
    secret: env.BETTER_AUTH_SECRET,
    ...(secondaryStorage ? { secondaryStorage } : {}),
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      storage: secondaryStorage ? 'secondary-storage' : 'memory',
    },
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
      // S1: input: false ensures /api/auth/update-user & sign-up can NEVER mutate privileged fields
      additionalFields: getAuthUserAdditionalFieldsConfig(),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (isSyntheticPhoneEmail(user.email)) {
              return {
                data: {
                  ...user,
                  emailIsSynthetic: true,
                  emailVerified: false,
                },
              };
            }
            return { data: user };
          },
        },
      },
    },
    session: {
      storeSessionInDatabase: true, // Always persist sessions in Supabase public.sessions even with Redis secondaryStorage
      expiresIn: 60 * 60 * 24 * 30, // 30d rolling for customers; staff capped at 8h in requirePermission
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: false, // Always validate live DB session so revocations cut access immediately
      },
    },
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ['google'],
      },
    },
    socialProviders:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {},
    plugins: [
      phoneNumber({
        otpLength: 6,
        expiresIn: 300, // 5-minute OTP TTL
        allowedAttempts: 5,
        // F1: Map Better Auth phoneNumber plugin columns cleanly onto Drizzle users.phoneE164
        schema: {
          user: {
            fields: {
              phoneNumber: 'phoneE164',
              phoneNumberVerified: 'phoneNumberVerified',
            },
          },
        },
        sendOTP: async ({ phoneNumber: rawPhone, code }) => {
          const phoneE164 = normalizeIndianPhoneE164(rawPhone);
          await dispatchPhoneOtp({ phoneE164, code });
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
      // Keep session & OAuth state cookies strictly host-only on the canonical apex domain
      // (www.firstrainfarms.com 308-redirects to firstrainfarms.com in next.config.ts).
      // Host-only cookies prevent duplicate cookie shadowing between host-only and Domain=.firstrainfarms.com cookies.
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProdRuntime(),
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
