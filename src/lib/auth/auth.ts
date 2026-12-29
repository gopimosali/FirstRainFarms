import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { emailOTP, phoneNumber } from 'better-auth/plugins';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { linkGuestOrdersAndAddressesForUser } from '@/lib/account/guest-order-link';
import { getDb, schema } from '@/lib/db';
import { renderEmailOtpEmail } from '@/lib/email/templates';
import { getEnv, isProdRuntime } from '@/lib/env';
import { sendGuardedTransactionalEmail } from '@/lib/notifications/mailer';
import { dispatchPhoneOtp } from '@/lib/notifications/otp';
import { buildBetterAuthSecondaryStorage } from '@/lib/security/rate-limit';
import {
  buildSyntheticPhoneEmail,
  isSyntheticPhoneEmail,
  normalizeIndianPhoneE164,
} from './email-guard';
import {
  acceptPendingInvitationForUser,
  isGoogleOAuthCallbackContext,
} from './invitations';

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
            const safeName =
              typeof user.name === 'string' && user.name.trim().length > 0
                ? user.name.trim()
                : 'First Rain Customer';
            if (isSyntheticPhoneEmail(user.email)) {
              return {
                data: {
                  ...user,
                  name: safeName,
                  emailIsSynthetic: true,
                  emailVerified: false,
                },
              };
            }
            return {
              data: {
                ...user,
                name: safeName,
              },
            };
          },
        },
      },
      account: {
        create: {
          after: async (account, ctx) => {
            if (account.providerId !== 'google' || !isGoogleOAuthCallbackContext(ctx)) {
              return;
            }
            try {
              const ipAddress =
                ctx?.headers?.get('x-forwarded-for')?.split(',')[0]?.trim() ??
                ctx?.headers?.get('x-real-ip') ??
                null;
              await acceptPendingInvitationForUser({
                userId: account.userId,
                ipAddress,
              });
            } catch (err) {
              console.error('[auth] failed to auto-accept invitation on Google account link:', err);
            }
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const [userRow] = await db
              .select({ status: schema.users.status })
              .from(schema.users)
              .where(eq(schema.users.id, session.userId))
              .limit(1);
            if (userRow && userRow.status !== 'ACTIVE') {
              throw new Error('This account has been closed or suspended.');
            }
            return { data: session };
          },
          after: async (session, ctx) => {
            // 1. Auto-claim any open Staff/Vendor invitation ONLY on verified Google OAuth sign-in
            if (isGoogleOAuthCallbackContext(ctx)) {
              try {
                const ipAddress =
                  session.ipAddress ??
                  ctx?.headers?.get('x-forwarded-for')?.split(',')[0]?.trim() ??
                  ctx?.headers?.get('x-real-ip') ??
                  null;
                await acceptPendingInvitationForUser({
                  userId: session.userId,
                  ipAddress,
                });
              } catch (err) {
                console.error('[auth] failed to auto-accept invitation on Google sign-in:', err);
              }
            }

            // 2. Auto-link prior guest orders & opted-in checkout addresses for verified phone/email
            try {
              await linkGuestOrdersAndAddressesForUser(session.userId);
            } catch (err) {
              console.error('[auth] failed to link guest orders on sign-in:', err);
            }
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
      emailOTP({
        otpLength: 6,
        expiresIn: 1800, // 30-minute OTP TTL
        allowedAttempts: 5,
        rateLimit: { window: 60, max: 5 },
        storeOTP: 'hashed',
        sendVerificationOTP: async ({ email, otp }) => {
          const cleanEmail = email.trim().toLowerCase();
          const html = renderEmailOtpEmail({
            otp,
            email: cleanEmail,
            expiresInMinutes: 30,
            supportEmail: env.MICROSOFT_MAIL_FROM ?? 'hello@firstrainfarms.com',
          });
          const result = await sendGuardedTransactionalEmail({
            to: cleanEmail,
            emailIsSynthetic: false,
            subject: `${otp} is your First Rain Farms verification code`,
            html,
            templateKey: 'auth_email_otp',
            referenceType: 'AUTH_OTP',
          });
          if (!result.sent) {
            if (!isProdRuntime() && env.AUTH_DEV_OTP_LOG === '1') {
              console.info(`[AUTH_DEV_EMAIL_OTP_LOG] ${cleanEmail}: ${otp}`);
              return;
            }
            throw new Error(result.skipped ?? 'EMAIL_OTP_DELIVERY_FAILED');
          }
        },
      }),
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

/**
 * Checks whether an email belongs to a privileged Staff or Vendor account
 * (has `permission_user` rows, a linked `vendor_id`, OR an active unexpired invitation).
 * Enforces AGENTS.md Invariant #2: Staff and Vendor accounts must sign in with Google OAuth.
 */
export async function isPrivilegedEmailAccount(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;

  const db = getDb();
  const [[row], [openInvite]] = await Promise.all([
    db
      .select({
        vendorId: schema.users.vendorId,
        permission: schema.permissionUser.permission,
      })
      .from(schema.users)
      .leftJoin(schema.permissionUser, eq(schema.permissionUser.userId, schema.users.id))
      .where(sql`lower(${schema.users.email}) = ${normalized}`)
      .limit(1),
    db
      .select({ id: schema.invitations.id })
      .from(schema.invitations)
      .where(
        and(
          sql`LOWER(${schema.invitations.email}) = ${normalized}`,
          isNull(schema.invitations.acceptedAt),
          gt(schema.invitations.expiresAt, new Date()),
        ),
      )
      .limit(1),
  ]);

  return Boolean((row && (row.vendorId || row.permission)) || openInvite);
}

/**
 * Checks whether an Indian mobile number (`phone_e164`) belongs to a privileged
 * Staff/Vendor account or a user with an active unexpired invitation.
 * Enforces AGENTS.md Invariant #2 (recycled SIM protection): Phone OTP can never
 * sign into or elevate Staff/Vendor accounts.
 */
export async function isPrivilegedPhoneAccount(phoneE164: string): Promise<boolean> {
  const normalized = phoneE164.trim();
  if (!normalized) return false;

  const db = getDb();
  const [row] = await db
    .select({
      email: schema.users.email,
      emailIsSynthetic: schema.users.emailIsSynthetic,
      vendorId: schema.users.vendorId,
      permission: schema.permissionUser.permission,
    })
    .from(schema.users)
    .leftJoin(schema.permissionUser, eq(schema.permissionUser.userId, schema.users.id))
    .where(eq(schema.users.phoneE164, normalized))
    .limit(1);

  if (!row) return false;
  if (row.vendorId || row.permission) return true;

  if (row.email && !row.emailIsSynthetic) {
    const emailLower = row.email.trim().toLowerCase();
    const [openInvite] = await db
      .select({ id: schema.invitations.id })
      .from(schema.invitations)
      .where(
        and(
          sql`LOWER(${schema.invitations.email}) = ${emailLower}`,
          isNull(schema.invitations.acceptedAt),
          gt(schema.invitations.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (openInvite) return true;
  }

  return false;
}
