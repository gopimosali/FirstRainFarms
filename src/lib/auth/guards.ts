import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { cache } from 'react';
import { getDb, schema } from '@/lib/db';
import { getAuth } from './auth';
import { isDeliverableEmail } from './email-guard';
import { type Permission } from './permissions';

export const STAFF_SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 hours (S7)
export const STEP_UP_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes after explicit step-up verification

export interface SessionWithPermissions {
  sessionId: string;
  sessionCreatedAt: Date;
  stepUpVerifiedAt: Date | null;
  user: {
    id: string;
    email: string | null;
    emailVerified: boolean;
    emailIsSynthetic: boolean;
    phoneE164: string | null;
    name: string;
    vendorId: string | null;
    status: string;
    twoFactorEnabled: boolean;
  };
  permissions: Set<Permission>;
}

/**
 * Fetches a live DB-backed Better Auth session + runtime permission_user keys.
 * Wrapped in React `cache()` so Layout + Page within the SAME HTTP request share
 * one live DB lookup instead of repeating 3-4 roundtrips, while still performing a
 * fresh live DB check on every new request (zero cross-request caching).
 */
export const getFreshSessionWithPermissions = cache(
  async (): Promise<SessionWithPermissions | null> => {
    const auth = getAuth();
    const reqHeaders = await headers();
    const session = await auth.api.getSession({ headers: reqHeaders });
    if (!session?.user?.id || !session.session?.id) return null;

    const db = getDb();
    const [[userRow], [sessionRow], permRows] = await Promise.all([
      db
        .select({
          id: schema.users.id,
          email: schema.users.email,
          emailVerified: schema.users.emailVerified,
          emailIsSynthetic: schema.users.emailIsSynthetic,
          phoneE164: schema.users.phoneE164,
          name: schema.users.name,
          vendorId: schema.users.vendorId,
          status: schema.users.status,
          twoFactorEnabled: schema.users.twoFactorEnabled,
        })
        .from(schema.users)
        .where(eq(schema.users.id, session.user.id))
        .limit(1),
      db
        .select({
          createdAt: schema.sessions.createdAt,
          stepUpVerifiedAt: schema.sessions.stepUpVerifiedAt,
        })
        .from(schema.sessions)
        .where(eq(schema.sessions.id, session.session.id))
        .limit(1),
      db
        .select({ permission: schema.permissionUser.permission })
        .from(schema.permissionUser)
        .where(eq(schema.permissionUser.userId, session.user.id)),
    ]);

    if (!userRow || userRow.status !== 'ACTIVE' || !sessionRow) return null;

    const permissions = new Set(permRows.map((r) => r.permission as Permission));
    const sessionCreatedAt = new Date(sessionRow.createdAt);
    const stepUpVerifiedAt = sessionRow.stepUpVerifiedAt
      ? new Date(sessionRow.stepUpVerifiedAt)
      : null;

    // S7: Staff/Vendor privileged accounts require verified non-synthetic email and <=8h sessions
    if (permissions.size > 0) {
      if (!userRow.emailVerified || !isDeliverableEmail(userRow.email, userRow.emailIsSynthetic)) {
        return null;
      }
      if (Date.now() - sessionCreatedAt.getTime() > STAFF_SESSION_MAX_AGE_MS) {
        return null;
      }
    }

    return {
      sessionId: session.session.id,
      sessionCreatedAt,
      stepUpVerifiedAt,
      user: userRow,
      permissions,
    };
  },
);

async function requireSessionWith(
  required: Permission[],
  scope: 'platform' | 'vendor',
): Promise<SessionWithPermissions> {
  const session = await getFreshSessionWithPermissions();
  if (!session) throw new Error('UNAUTHORIZED');
  if (!required.some((p) => session.permissions.has(p))) throw new Error('FORBIDDEN');
  // Vendor accounts share keys like orders:read with staff; those keys are vendor-scoped for them.
  if (scope === 'platform' && session.user.vendorId) throw new Error('FORBIDDEN');
  if (scope === 'vendor' && !session.user.vendorId) throw new Error('VENDOR_SCOPE_REQUIRED');
  return session;
}

/** Platform-wide (Admin/Staff) gate: vendor accounts are always rejected. */
export async function requirePermission(required: Permission): Promise<SessionWithPermissions> {
  return requireSessionWith([required], 'platform');
}

/** Platform-wide (Admin/Staff) gate: vendor accounts are always rejected. */
export async function requireAnyPermission(
  required: Permission[],
): Promise<SessionWithPermissions> {
  return requireSessionWith(required, 'platform');
}

/**
 * Pure helper to test step-up freshness cleanly.
 */
export function isStepUpFresh(stepUpVerifiedAt: Date | null, nowMs = Date.now()): boolean {
  if (!stepUpVerifiedAt) return false;
  const ageMs = nowMs - stepUpVerifiedAt.getTime();
  return ageMs >= 0 && ageMs <= STEP_UP_MAX_AGE_MS;
}

/**
 * S7: High-risk finance & RBAC actions (payouts:execute, orders:refund, users:manage)
 * require an explicit step-up verification timestamp persisted on `sessions.step_up_verified_at`
 * (stamped via POST /api/auth/step-up after fresh Google OAuth re-authentication) within 15 minutes.
 */
export async function requireStepUpAuth(required: Permission): Promise<SessionWithPermissions> {
  const session = await requirePermission(required);
  if (!isStepUpFresh(session.stepUpVerifiedAt)) {
    throw new Error('STEP_UP_AUTH_REQUIRED');
  }
  return session;
}

export async function requireVendorScope(
  required: Permission,
): Promise<{ session: SessionWithPermissions; vendorId: string }> {
  const session = await requireSessionWith([required], 'vendor');
  return { session, vendorId: session.user.vendorId! };
}

export async function requireAnyVendorScope(
  required: Permission[],
): Promise<{ session: SessionWithPermissions; vendorId: string }> {
  const session = await requireSessionWith(required, 'vendor');
  return { session, vendorId: session.user.vendorId! };
}

/**
 * S11: Versioned, expiring, rotation-ready HMAC-SHA256 guest cookie format:
 *   v1.<kid>.<expEpochSec>.<base64urlPayload>.<hmac>
 */
export function signGuestCookieValue(
  payload: string,
  secret: string,
  options?: { ttlSeconds?: number; kid?: string; nowSec?: number },
): string {
  const kid = options?.kid ?? 'k1';
  const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds ?? 60 * 60 * 24 * 30; // 30 days default
  const exp = nowSec + ttl;
  const encodedPayload = Buffer.from(payload, 'utf8').toString('base64url');
  const body = `v1.${kid}.${exp}.${encodedPayload}`;
  const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${mac}`;
}

export function verifyGuestCookieValue(
  signedValue: string,
  secretOrSecrets: string | { current: string; previous?: string },
  options?: { nowSec?: number },
): string | null {
  const secrets =
    typeof secretOrSecrets === 'string'
      ? [secretOrSecrets]
      : [secretOrSecrets.current, ...(secretOrSecrets.previous ? [secretOrSecrets.previous] : [])];

  const parts = signedValue.split('.');
  if (parts.length !== 5 || parts[0] !== 'v1') return null;

  const [, kid, expStr, encodedPayload, providedMac] = parts;
  if (!kid || !expStr || !encodedPayload || !providedMac) return null;

  const exp = Number(expStr);
  const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isInteger(exp) || exp <= nowSec) return null;

  const body = `v1.${kid}.${expStr}.${encodedPayload}`;
  const providedBuf = Buffer.from(providedMac);

  for (const secret of secrets) {
    const expectedMac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    const expectedBuf = Buffer.from(expectedMac);
    if (
      providedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return Buffer.from(encodedPayload, 'base64url').toString('utf8');
    }
  }

  return null;
}
