import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Permission } from './permissions';

interface MockSessionUser {
  id: string;
  email: string | null;
  emailVerified: boolean;
  emailIsSynthetic: boolean;
  phoneE164: string | null;
  name: string;
  vendorId: string | null;
  status: string;
  twoFactorEnabled: boolean;
}

const state = vi.hoisted(() => ({
  session: null as null | {
    sessionId: string;
    sessionCreatedAt: Date;
    stepUpVerifiedAt: Date | null;
    user: MockSessionUser;
    permissions: Set<Permission>;
  },
  userRow: null as null | {
    id: string;
    name: string;
    email: string | null;
    emailVerified: boolean;
    emailIsSynthetic: boolean;
    phoneE164: string | null;
    phoneNumberVerified: boolean;
    marketingOptIn: boolean;
    createdAt: Date;
  },
  duplicatePhoneOwner: null as null | { id: string },
  openPaidOrder: null as null | { id: string; orderNumber: string },
  updatePayload: null as Record<string, unknown> | null,
  deletedSessions: false,
  auditInserted: null as Record<string, unknown> | null,
}));

vi.mock('@/lib/auth/guards', () => ({
  getFreshSessionWithPermissions: async () => state.session,
}));

vi.mock('@/lib/security/rate-limit', () => ({
  checkSlidingLimit: async () => ({ allowed: true }),
}));

vi.mock('@/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db')>();
  let userSelectCount = 0;

  const makeSelect = () => ({
    from: (table: unknown) => ({
      where: () => ({
        limit: async () => {
          if (table === actual.schema.orders) {
            return state.openPaidOrder ? [state.openPaidOrder] : [];
          }
          if (table === actual.schema.users) {
            userSelectCount += 1;
            if (userSelectCount === 1) {
              return state.userRow ? [state.userRow] : [];
            }
            return state.duplicatePhoneOwner ? [state.duplicatePhoneOwner] : [];
          }
          return [];
        },
      }),
    }),
  });

  const makeTx = () => ({
    update: () => ({
      set: (payload: Record<string, unknown>) => {
        state.updatePayload = payload;
        return {
          where: () => ({
            returning: async () => [
              {
                id: state.userRow?.id ?? 'user-1',
                name: (payload.name as string | undefined) ?? state.userRow?.name ?? 'Asha',
                phoneE164: (payload.phoneE164 as string | null | undefined) ?? null,
                phoneNumberVerified: (payload.phoneNumberVerified as boolean | undefined) ?? false,
                marketingOptIn: (payload.marketingOptIn as boolean | undefined) ?? false,
              },
            ],
          }),
        };
      },
    }),
    delete: () => ({
      where: async () => {
        state.deletedSessions = true;
      },
    }),
    insert: () => ({
      values: async (vals: Record<string, unknown>) => {
        state.auditInserted = vals;
      },
    }),
  });

  const db = {
    select: () => makeSelect(),
    update: () => makeTx().update(),
    transaction: async (fn: (tx: ReturnType<typeof makeTx>) => Promise<void>) => fn(makeTx()),
    _resetSelectCount: () => {
      userSelectCount = 0;
    },
  };

  return { ...actual, getDb: () => db };
});

const { GET: getProfile, PATCH: patchProfile, normalizeProfilePhone } = await import(
  '@/app/api/account/profile/route'
);
const { POST: closeAccount } = await import('@/app/api/account/close/route');
const { getDb } = await import('@/lib/db');

function makeCustomerSession(overrides?: Partial<MockSessionUser>, perms: Permission[] = []) {
  return {
    sessionId: 'sess-1',
    sessionCreatedAt: new Date(),
    stepUpVerifiedAt: null,
    user: {
      id: 'user-1',
      email: 'asha@example.com',
      emailVerified: true,
      emailIsSynthetic: false,
      phoneE164: '+919876543210',
      name: 'Asha Devi',
      vendorId: null,
      status: 'ACTIVE',
      twoFactorEnabled: false,
      ...overrides,
    },
    permissions: new Set<Permission>(perms),
  };
}

describe('Account Profile & Close Account APIs', () => {
  beforeEach(() => {
    state.session = null;
    state.userRow = {
      id: 'user-1',
      name: 'Asha Devi',
      email: 'asha@example.com',
      emailVerified: true,
      emailIsSynthetic: false,
      phoneE164: '+919876543210',
      phoneNumberVerified: true,
      marketingOptIn: false,
      createdAt: new Date('2026-12-01T00:00:00Z'),
    };
    state.duplicatePhoneOwner = null;
    state.openPaidOrder = null;
    state.updatePayload = null;
    state.deletedSessions = false;
    state.auditInserted = null;
    (getDb() as unknown as { _resetSelectCount: () => void })._resetSelectCount();
  });

  it('normalizes Indian and international phone numbers cleanly', () => {
    expect(normalizeProfilePhone('98765 43210')).toBe('+919876543210');
    expect(normalizeProfilePhone('+1 (415) 555-1234')).toBe('+14155551234');
    expect(normalizeProfilePhone('')).toBeNull();
    expect(normalizeProfilePhone(null)).toBeNull();
  });

  it('rejects unauthenticated requests with 401 before validation', async () => {
    const r1 = await getProfile();
    expect(r1.status).toBe(401);

    const r2 = await patchProfile(
      new Request('http://localhost:3000/api/account/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '' }),
      }),
    );
    expect(r2.status).toBe(401);

    const r3 = await closeAccount(
      new Request('http://localhost:3000/api/account/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'WRONG' }),
      }),
    );
    expect(r3.status).toBe(401);
  });

  it('updates customer profile name, phone, and marketing opt-in', async () => {
    state.session = makeCustomerSession();

    const res = await patchProfile(
      new Request('http://localhost:3000/api/account/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Asha Kumari',
          phone: '98765 11111',
          marketing_opt_in: true,
        }),
      }),
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; profile: Record<string, unknown> };
    expect(json.ok).toBe(true);
    expect(state.updatePayload).toMatchObject({
      name: 'Asha Kumari',
      phoneE164: '+919876511111',
      phoneNumberVerified: false,
      marketingOptIn: true,
    });
  });

  it('prevents phone-only synthetic-email accounts from removing their mobile number', async () => {
    state.session = makeCustomerSession({
      email: '919876543210@phone.firstrainfarms.internal',
      emailIsSynthetic: true,
      emailVerified: false,
    });
    state.userRow = {
      ...state.userRow!,
      email: '919876543210@phone.firstrainfarms.internal',
      emailIsSynthetic: true,
      emailVerified: false,
    };

    const res = await patchProfile(
      new Request('http://localhost:3000/api/account/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Phone User', phone: null }),
      }),
    );
    expect(res.status).toBe(400);
  });

  it('blocks Staff and Vendor accounts from self-closing with 403', async () => {
    state.session = makeCustomerSession({}, ['orders:read']);
    const staffRes = await closeAccount(
      new Request('http://localhost:3000/api/account/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'CLOSE' }),
      }),
    );
    expect(staffRes.status).toBe(403);

    state.session = makeCustomerSession({ vendorId: 'vendor-1' }, ['products:read']);
    const vendorRes = await closeAccount(
      new Request('http://localhost:3000/api/account/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'CLOSE' }),
      }),
    );
    expect(vendorRes.status).toBe(403);
  });

  it('blocks closing a customer account when a paid order is still in progress', async () => {
    state.session = makeCustomerSession();
    state.openPaidOrder = { id: 'ord-1', orderNumber: 'FRF-2026-000101' };

    const res = await closeAccount(
      new Request('http://localhost:3000/api/account/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'CLOSE' }),
      }),
    );
    expect(res.status).toBe(409);
    const json = (await res.json()) as { code?: string };
    expect(json.code).toBe('OPEN_ORDERS_EXIST');
  });

  it('soft-closes customer account, revokes sessions, logs audit_logs, and clears cookies', async () => {
    state.session = makeCustomerSession();

    const res = await closeAccount(
      new Request('http://localhost:3000/api/account/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'CLOSE', reason: 'Moving abroad' }),
      }),
    );

    expect(res.status).toBe(200);
    expect(state.updatePayload).toMatchObject({
      status: 'SUSPENDED',
      marketingOptIn: false,
    });
    expect(state.deletedSessions).toBe(true);
    expect(state.auditInserted).toMatchObject({
      actorUserId: 'user-1',
      action: 'ACCOUNT_CLOSED',
      entityType: 'USER',
      entityId: 'user-1',
    });
    expect(res.headers.get('set-cookie')).toContain('better-auth.session_token=; Max-Age=0');
  });
});
