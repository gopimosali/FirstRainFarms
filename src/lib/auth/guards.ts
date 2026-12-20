import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { getDb, schema } from '@/lib/db';
import { getAuth } from './auth';
import { type Permission } from './permissions';

export interface SessionWithPermissions {
  user: {
    id: string;
    email: string | null;
    emailIsSynthetic: boolean;
    phoneE164: string | null;
    name: string;
    vendorId: string | null;
    status: string;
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
  if (!session?.user?.id) return null;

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
    })
    .from(schema.users)
    .where(eq(schema.users.id, session.user.id))
    .limit(1);

  if (!userRow || userRow.status !== 'ACTIVE') return null;

  const permRows = await db
    .select({ permission: schema.permissionUser.permission })
    .from(schema.permissionUser)
    .where(eq(schema.permissionUser.userId, userRow.id));

  return {
    user: userRow,
    permissions: new Set(permRows.map((r) => r.permission as Permission)),
  };
}

export async function requirePermission(required: Permission): Promise<SessionWithPermissions> {
  const session = await getFreshSessionWithPermissions();
  if (!session) throw new Error('UNAUTHORIZED');
  if (!session.permissions.has(required)) throw new Error('FORBIDDEN');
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
 * Signs an HttpOnly guest cookie value (e.g. frf_guest_order or frf_guest_cart)
 * using HMAC-SHA256 with timing-safe verification.
 */
export function signGuestCookieValue(payload: string, secret: string): string {
  const mac = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${mac}`;
}

export function verifyGuestCookieValue(signedValue: string, secret: string): string | null {
  const dotIdx = signedValue.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const payload = signedValue.slice(0, dotIdx);
  const providedMac = signedValue.slice(dotIdx + 1);
  const expectedMac = crypto.createHmac('sha256', secret).update(payload).digest('base64url');

  const a = Buffer.from(providedMac);
  const b = Buffer.from(expectedMac);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  return payload;
}
