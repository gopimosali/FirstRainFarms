import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STAFF_SESSION_MAX_AGE_MS } from './guards';
import { ROLE_TEMPLATES } from './permissions';

interface MockUser {
  id: string;
  email: string | null;
  emailVerified: boolean;
  emailIsSynthetic: boolean;
  vendorId: string | null;
  status: string;
}

interface MockInvite {
  id: string;
  email: string;
  templateSlug: string;
  permissionsJson: string[] | null;
  vendorId: string | null;
  invitedBy: string;
  expiresAt: Date;
  acceptedAt: Date | null;
}

const mockState = vi.hoisted(() => ({
  session: null as {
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
    permissions: Set<string>;
  } | null,
  user: null as MockUser | null,
  hasGoogleAccount: true,
  activeInvite: null as MockInvite | null,
  claimReturnsEmpty: false,
  existingPerms: [] as string[],
  insertedPerms: [] as Array<{ userId: string; permission: string; assignedBy: string }>,
  updatedVendorIds: [] as Array<string | null>,
  auditRows: [] as Array<Record<string, unknown>>,
  supersededUpdates: 0,
}));

vi.mock('./guards', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./guards')>();
  return {
    ...actual,
    getFreshSessionWithPermissions: async () => mockState.session,
  };
});

vi.mock('@/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db')>();

  const makeSelect = () => () => ({
    from: (table: unknown) => ({
      where: () => {
        let rows: unknown[] = [];
        if (table === actual.schema.users) {
          rows = mockState.user ? [mockState.user] : [];
        } else if (table === actual.schema.accounts) {
          rows = mockState.hasGoogleAccount ? [{ id: 'acc-google-1' }] : [];
        } else if (table === actual.schema.invitations) {
          rows = mockState.activeInvite ? [mockState.activeInvite] : [];
        } else if (table === actual.schema.permissionUser) {
          rows = mockState.existingPerms.map((permission) => ({ permission }));
        }
        const resolved = Promise.resolve(rows);
        return {
          orderBy: () => ({ limit: () => resolved }),
          limit: () => resolved,
          then: resolved.then.bind(resolved),
        };
      },
    }),
  });

  const tx = {
    select: makeSelect(),
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: () => {
          if (table === actual.schema.invitations) {
            if ('acceptedAt' in values) {
              return {
                returning: async () =>
                  mockState.claimReturnsEmpty || !mockState.activeInvite
                    ? []
                    : [{ ...mockState.activeInvite, acceptedAt: values.acceptedAt }],
              };
            }
            mockState.supersededUpdates += 1;
            return Promise.resolve([]);
          }
          if (table === actual.schema.users && 'vendorId' in values) {
            mockState.updatedVendorIds.push(values.vendorId as string | null);
            return Promise.resolve([]);
          }
          return Promise.resolve([]);
        },
      }),
    }),
    insert: (table: unknown) => ({
      values: (val: Record<string, unknown>) => {
        if (table === actual.schema.permissionUser) {
          mockState.insertedPerms.push(
            val as { userId: string; permission: string; assignedBy: string },
          );
          return { onConflictDoNothing: async () => undefined };
        }
        if (table === actual.schema.auditLogs) {
          mockState.auditRows.push(val);
          return Promise.resolve(undefined);
        }
        return Promise.resolve(undefined);
      },
    }),
  };

  const db = {
    select: makeSelect(),
    transaction: async <T>(fn: (t: typeof tx) => Promise<T>): Promise<T> => fn(tx),
  };

  return { ...actual, getDb: () => db };
});

const {
  acceptPendingInvitationForUser,
  getPendingInvitationBannerState,
  isGoogleOAuthCallbackContext,
} = await import('./invitations');
const { POST: acceptInvitationRoute } = await import('@/app/api/invitations/accept/route');

function makeUser(overrides: Partial<MockUser> = {}): MockUser {
  return {
    id: 'user-1',
    email: 'staff@gmail.com',
    emailVerified: true,
    emailIsSynthetic: false,
    vendorId: null,
    status: 'ACTIVE',
    ...overrides,
  };
}

function makeInvite(overrides: Partial<MockInvite> = {}): MockInvite {
  return {
    id: 'invite-1',
    email: 'staff@gmail.com',
    templateSlug: 'order_manager',
    permissionsJson: null,
    vendorId: null,
    invitedBy: 'admin-1',
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    acceptedAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  mockState.session = null;
  mockState.user = makeUser();
  mockState.hasGoogleAccount = true;
  mockState.activeInvite = makeInvite();
  mockState.claimReturnsEmpty = false;
  mockState.existingPerms = [];
  mockState.insertedPerms = [];
  mockState.updatedVendorIds = [];
  mockState.auditRows = [];
  mockState.supersededUpdates = 0;
});

describe('isGoogleOAuthCallbackContext', () => {
  it('accepts ONLY Google OAuth callback and Google social sign-in contexts', () => {
    expect(
      isGoogleOAuthCallbackContext({ path: '/callback/:id', params: { id: 'google' } }),
    ).toBe(true);
    expect(isGoogleOAuthCallbackContext({ path: '/callback/google' })).toBe(true);
    expect(
      isGoogleOAuthCallbackContext({ path: '/sign-in/social', body: { provider: 'google' } }),
    ).toBe(true);

    // Must reject Phone OTP, Email OTP, other OAuth providers, and empty contexts
    expect(
      isGoogleOAuthCallbackContext({ path: '/callback/:id', params: { id: 'apple' } }),
    ).toBe(false);
    expect(isGoogleOAuthCallbackContext({ path: '/phone-number/verify' })).toBe(false);
    expect(isGoogleOAuthCallbackContext({ path: '/sign-in/email-otp' })).toBe(false);
    expect(isGoogleOAuthCallbackContext(null)).toBe(false);
    expect(isGoogleOAuthCallbackContext(undefined)).toBe(false);
  });
});

describe('acceptPendingInvitationForUser', () => {
  it('atomically claims a pending staff invitation, grants template permissions, expires duplicates, and logs audit trail', async () => {
    const result = await acceptPendingInvitationForUser({
      userId: 'user-1',
      ipAddress: '203.0.113.10',
    });

    expect(result).toEqual({
      status: 'ACCEPTED',
      invitationId: 'invite-1',
      templateSlug: 'order_manager',
      vendorId: null,
      grantedPermissions: ROLE_TEMPLATES.order_manager!.permissions,
    });
    expect(mockState.insertedPerms.map((p) => p.permission)).toEqual(
      ROLE_TEMPLATES.order_manager!.permissions,
    );
    expect(mockState.insertedPerms.every((p) => p.assignedBy === 'admin-1')).toBe(true);
    expect(mockState.updatedVendorIds).toEqual([]);
    expect(mockState.supersededUpdates).toBe(1);
    expect(mockState.auditRows).toHaveLength(1);
    expect(mockState.auditRows[0]).toMatchObject({
      actorUserId: 'user-1',
      action: 'INVITATION_ACCEPTED',
      entityType: 'USER',
      entityId: 'user-1',
      ipAddress: '203.0.113.10',
    });
  });

  it('claims a vendor invitation and attaches vendor_id with vendor-scoped permissions', async () => {
    mockState.activeInvite = makeInvite({
      templateSlug: 'vendor',
      vendorId: 'vendor-99',
      permissionsJson: ['products:read', 'orders:read'],
    });

    const result = await acceptPendingInvitationForUser({ userId: 'user-1' });
    expect(result).toEqual({
      status: 'ACCEPTED',
      invitationId: 'invite-1',
      templateSlug: 'vendor',
      vendorId: 'vendor-99',
      grantedPermissions: ['products:read', 'orders:read'],
    });
    expect(mockState.updatedVendorIds).toEqual(['vendor-99']);
  });

  it('blocks non-Google, unverified, synthetic, and suspended accounts', async () => {
    mockState.hasGoogleAccount = false;
    await expect(acceptPendingInvitationForUser({ userId: 'user-1' })).resolves.toMatchObject({
      status: 'GOOGLE_ACCOUNT_REQUIRED',
    });

    mockState.hasGoogleAccount = true;
    mockState.user = makeUser({ emailVerified: false });
    await expect(acceptPendingInvitationForUser({ userId: 'user-1' })).resolves.toMatchObject({
      status: 'EMAIL_NOT_VERIFIED',
    });

    mockState.user = makeUser({
      email: '919876543210@phone.firstrainfarms.internal',
      emailIsSynthetic: true,
    });
    await expect(acceptPendingInvitationForUser({ userId: 'user-1' })).resolves.toMatchObject({
      status: 'EMAIL_NOT_VERIFIED',
    });

    mockState.user = makeUser({ status: 'SUSPENDED' });
    await expect(acceptPendingInvitationForUser({ userId: 'user-1' })).resolves.toMatchObject({
      status: 'USER_INACTIVE',
    });
  });

  it('returns NO_ACTIVE_INVITATION when none exists or when a concurrent request wins the claim', async () => {
    mockState.activeInvite = null;
    await expect(acceptPendingInvitationForUser({ userId: 'user-1' })).resolves.toMatchObject({
      status: 'NO_ACTIVE_INVITATION',
    });

    mockState.activeInvite = makeInvite();
    mockState.claimReturnsEmpty = true;
    await expect(acceptPendingInvitationForUser({ userId: 'user-1' })).resolves.toMatchObject({
      status: 'NO_ACTIVE_INVITATION',
    });
    expect(mockState.insertedPerms).toHaveLength(0);
  });

  it('prevents mixing platform staff and vendor scopes on the same user account', async () => {
    mockState.user = makeUser({ vendorId: 'vendor-existing' });
    mockState.activeInvite = makeInvite({ templateSlug: 'order_manager', vendorId: null });
    await expect(acceptPendingInvitationForUser({ userId: 'user-1' })).resolves.toMatchObject({
      status: 'SCOPE_CONFLICT',
    });

    mockState.user = makeUser({ vendorId: null });
    mockState.existingPerms = ['orders:read'];
    mockState.activeInvite = makeInvite({ templateSlug: 'vendor', vendorId: 'vendor-99' });
    await expect(acceptPendingInvitationForUser({ userId: 'user-1' })).resolves.toMatchObject({
      status: 'SCOPE_CONFLICT',
    });
  });
});

describe('POST /api/invitations/accept', () => {
  function setSession(overrides: { sessionCreatedAt?: Date } = {}) {
    mockState.session = {
      sessionId: 'sess-1',
      sessionCreatedAt: overrides.sessionCreatedAt ?? new Date(),
      stepUpVerifiedAt: null,
      user: {
        id: 'user-1',
        email: 'staff@gmail.com',
        emailVerified: true,
        emailIsSynthetic: false,
        phoneE164: null,
        name: 'Staff Member',
        vendorId: null,
        status: 'ACTIVE',
        twoFactorEnabled: false,
      },
      permissions: new Set(),
    };
  }

  it('returns 401 when unauthenticated or when session exceeds 8h privileged window', async () => {
    const unauth = await acceptInvitationRoute(
      new Request('http://test/api/invitations/accept', { method: 'POST' }),
    );
    expect(unauth.status).toBe(401);

    setSession({ sessionCreatedAt: new Date(Date.now() - STAFF_SESSION_MAX_AGE_MS - 60_000) });
    const stale = await acceptInvitationRoute(
      new Request('http://test/api/invitations/accept', { method: 'POST' }),
    );
    expect(stale.status).toBe(401);
    await expect(stale.json()).resolves.toMatchObject({ code: 'FRESH_GOOGLE_SIGNIN_REQUIRED' });
  });

  it('returns 403 for non-Google users, 404 when no open invite exists, and 200 on claim', async () => {
    setSession();
    mockState.hasGoogleAccount = false;
    const nonGoogle = await acceptInvitationRoute(
      new Request('http://test/api/invitations/accept', { method: 'POST' }),
    );
    expect(nonGoogle.status).toBe(403);

    mockState.hasGoogleAccount = true;
    mockState.activeInvite = null;
    const missing = await acceptInvitationRoute(
      new Request('http://test/api/invitations/accept', { method: 'POST' }),
    );
    expect(missing.status).toBe(404);

    mockState.activeInvite = makeInvite();
    const accepted = await acceptInvitationRoute(
      new Request('http://test/api/invitations/accept', { method: 'POST' }),
    );
    expect(accepted.status).toBe(200);
    await expect(accepted.json()).resolves.toMatchObject({
      ok: true,
      invitation_id: 'invite-1',
      template_slug: 'order_manager',
      vendor_id: null,
      granted_count: ROLE_TEMPLATES.order_manager!.permissions.length,
    });
  });
});

describe('getPendingInvitationBannerState', () => {
  it('allows direct activation ONLY for verified email + linked Google + fresh <=8h session', async () => {
    const now = 1_750_000_000_000;
    const baseSession = {
      sessionCreatedAt: new Date(now - 60_000),
      user: {
        id: 'user-1',
        email: 'staff@gmail.com',
        emailVerified: true,
        emailIsSynthetic: false,
      },
    };

    mockState.hasGoogleAccount = true;
    const direct = await getPendingInvitationBannerState(baseSession, now);
    expect(direct?.canAcceptDirectly).toBe(true);
    expect(direct?.invite.templateLabel).toBe('Order Manager');

    // Stale > 8h Google session requires fresh Google sign-in
    const stale = await getPendingInvitationBannerState(
      { ...baseSession, sessionCreatedAt: new Date(now - STAFF_SESSION_MAX_AGE_MS - 1000) },
      now,
    );
    expect(stale?.canAcceptDirectly).toBe(false);

    // Email OTP user without linked Google account requires Google sign-in
    mockState.hasGoogleAccount = false;
    const emailOtpOnly = await getPendingInvitationBannerState(baseSession, now);
    expect(emailOtpOnly?.canAcceptDirectly).toBe(false);

    // Synthetic phone-only email returns null
    const phoneOnly = await getPendingInvitationBannerState(
      {
        ...baseSession,
        user: {
          ...baseSession.user,
          email: '919876543210@phone.firstrainfarms.internal',
          emailIsSynthetic: true,
        },
      },
      now,
    );
    expect(phoneOnly).toBeNull();
  });
});
