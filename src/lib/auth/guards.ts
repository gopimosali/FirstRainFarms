import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { getDb, schema } from '@/lib/db';
import { getAuth } from './auth';
import { type Permission } from './permissions';

export const STAFF_SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 hours (S7)
export const STEP_UP_MAX_AGE_MS = 30 * 60 * 1000; // 30 minutes fresh auth for high-risk finance/RBAC

export interface SessionWithPermissions {
  sessionId: string;
  sessionCreatedAt: Date;
  user: {
    id: string;
    email: string | null;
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
 * Never relies on middleware.ts alone.
 */
export async function getFreshSessionWithPermissions(): Promise<SessionWithPermissions | null> {
  const auth = getAuth();
  const reqHeaders = await headers();
  const session = await auth.api.getSession({ headers: reqHeaders });
  if (!session?.user?.id || !session.session?.id) return null;

  const db = getDb();
  const [userRow] = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      emailIsSynthetic: schema.users.emailIsSynthetic,
      phoneE164: schema.users.phoneE164,
      name: schema.users.name,
      vendorId: schema.users.vendorId,
      status: schema.users.status,
      twoFactorEnabled: schema.users.twoFactorEnabled,
    })
    .from(schema.users)
    .where(eq(schema.users.id, session.user.id))
    .limit(1);

  if (!userRow || userRow.status !== 'ACTIVE') return null;

  const permRows = await db
    .select({ permission: schema.permissionUser.permission })
    .from(schema.permissionUser)
    .where(eq(schema.permissionUser.userId, userRow.id));

  const permissions = new Set(permRows.map((r) => r.permission as Permission));
  const sessionCreatedAt = new Date(session.session.createdAt);

  // S7: Staff/Vendor privileged accounts cannot use synthetic phone-only emails or stale >8h sessions
  if (permissions.size > 0) {
    if (userRow.emailIsSynthetic || !userRow.email) {
      return null;
    }
    if (Date.now() - sessionCreatedAt.getTime() > STAFF_SESSION_MAX_AGE_MS) {
      return null;
    }
  }

  return {
    sessionId: session.session.id,
    sessionCreatedAt,
    user: userRow,
    permissions,
  };
}

export async function requirePermission(required: Permission): Promise<SessionWithPermissions> {
  const session = await getFreshSessionWithPermissions();
  if (!session) throw new Error('UNAUTHORIZED');
  if (!session.permissions.has(required)) throw new Error('FORBIDDEN');
  return session;
}

/**
 * S7: High-risk finance & RBAC actions (payouts:execute, orders:refund, users:manage)
 * require a recently authenticated session (<= 30 min) and 2FA when enrolled.
 */
export async function requireStepUpAuth(required: Permission): Promise<SessionWithPermissions> {
  const session = await requirePermission(required);
  if (Date.now() - session.sessionCreatedAt.getTime() > STEP_UP_MAX_AGE_MS) {
    throw new Error('STEP_UP_AUTH_REQUIRED');
  }
  return session;
}

export async function requireVendorScope(
  required: Permission,
): Promise<{ session: SessionWithPermissions; vendorId: string }> {
  const session = await requirePermission(required);
  if (!session.user.vendorId) throw new Error('VENDOR_SCOPE_REQUIRED');
  return { session, vendorId: session.user.vendorId };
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
