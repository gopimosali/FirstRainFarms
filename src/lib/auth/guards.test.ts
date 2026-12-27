import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ROLE_TEMPLATES, type Permission } from './permissions';

interface FakeAccount {
  vendorId: string | null;
  permissions: Permission[];
  stepUpVerifiedAt?: Date | null;
}

const state = vi.hoisted(() => ({
  account: null as FakeAccount | null,
  handler: vi.fn(),
}));

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock('./auth', () => ({
  getAuth: () => ({
    api: {
      getSession: async () =>
        state.account ? { user: { id: 'user-1' }, session: { id: 'session-1' } } : null,
    },
  }),
}));
vi.mock('@/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db')>();
  const rowsFor = (table: unknown): unknown[] => {
    const account = state.account!;
    if (table === actual.schema.users) {
      return [{
        id: 'user-1',
        email: 'member@example.com',
        emailVerified: true,
        emailIsSynthetic: false,
        phoneE164: null,
        name: 'Member',
        vendorId: account.vendorId,
        status: 'ACTIVE',
        twoFactorEnabled: false,
      }];
    }
    if (table === actual.schema.sessions) {
      return [{ createdAt: new Date(), stepUpVerifiedAt: account.stepUpVerifiedAt ?? null }];
    }
    return account.permissions.map((permission) => ({ permission }));
  };
  const db = {
    select: () => ({
      from: (table: unknown) => ({
        where: () => {
          const rows = Promise.resolve(rowsFor(table));
          return { limit: () => rows, then: rows.then.bind(rows) };
        },
      }),
    }),
    transaction: async (fn: (tx: unknown) => unknown) =>
      fn({ insert: () => ({ values: async () => undefined }) }),
  };
  return { ...actual, getDb: () => db };
});

const { requireAnyPermission, requireAnyVendorScope, requirePermission, requireVendorScope } =
  await import('./guards');
const { buildAdminNavGroups, buildStaffNavGroups, buildVendorNavGroups } = await import(
  '@/lib/console/navigation'
);
const { executeGuardedMutation } = await import('@/lib/server/action-wrapper');
const { GET: getInvoice } = await import('@/app/api/admin/orders/[id]/invoice/route');
const { POST: dispatchOrder } = await import('@/app/api/admin/orders/dispatch/route');
const { POST: recordAdminMtoHarvest } = await import('@/app/api/admin/orders/mto-harvest/route');
const { GET: getOrderStatus } = await import('@/app/api/orders/[id]/status/route');
const { GET: getShippingRadius } = await import('@/app/api/admin/shipping/radius/route');
const { POST: upsertShippingPincodes } = await import('@/app/api/admin/shipping/pincodes/route');
const { GET: getShippingRules, PUT: updateShippingRules } = await import(
  '@/app/api/admin/shipping/rules/route'
);

const ORDER_ID = '00000000-0000-4000-8000-000000000001';
const vendor: FakeAccount = { vendorId: 'vendor-1', permissions: ROLE_TEMPLATES.vendor!.permissions };
const fulfillmentStaff: FakeAccount = {
  vendorId: null,
  permissions: ROLE_TEMPLATES.fulfillment_staff!.permissions,
};

function guardedMutation(permission: Permission, requireVendor = false) {
  return executeGuardedMutation({
    permission,
    requireVendor,
    schema: z.object({}),
    rawInput: {},
    handler: async ({ vendorId }) => {
      state.handler(vendorId);
      return { data: { vendorId } };
    },
  });
}

beforeEach(() => {
  state.account = null;
  state.handler.mockClear();
});

describe('Permission gates', () => {
  it('rejects vendor accounts from platform gates even when they hold the shared key', async () => {
    state.account = vendor;
    await expect(requirePermission('orders:read')).rejects.toThrow('FORBIDDEN');
    await expect(requireAnyPermission(['products:read', 'media:manage'])).rejects.toThrow('FORBIDDEN');
    await expect(requireVendorScope('orders:read')).resolves.toMatchObject({ vendorId: 'vendor-1' });
  });

  it('keeps staff on platform gates and out of the vendor portal', async () => {
    state.account = fulfillmentStaff;
    await expect(requirePermission('orders:fulfill')).resolves.toBeDefined();
    await expect(requirePermission('payments:verify')).rejects.toThrow('FORBIDDEN');
    await expect(requireVendorScope('orders:read')).rejects.toThrow('VENDOR_SCOPE_REQUIRED');
    state.account = null;
    await expect(requirePermission('orders:read')).rejects.toThrow('UNAUTHORIZED');
  });

  it('blocks vendors from platform mutations before running the handler', async () => {
    state.account = vendor;
    await expect(guardedMutation('orders:fulfill')).resolves.toMatchObject({ ok: false, code: 'FORBIDDEN' });
    await expect(guardedMutation('orders:fulfill', true)).resolves.toEqual({ ok: true, data: { vendorId: 'vendor-1' } });
    state.account = fulfillmentStaff;
    await expect(guardedMutation('orders:fulfill', true)).resolves.toMatchObject({ code: 'VENDOR_SCOPE_REQUIRED' });
    expect(state.handler).toHaveBeenCalledTimes(1);
  });

  it('requires a fresh step-up for refunds, payouts and access changes', async () => {
    state.account = { vendorId: null, permissions: ['orders:refund'], stepUpVerifiedAt: null };
    await expect(guardedMutation('orders:refund')).resolves.toMatchObject({ code: 'STEP_UP_AUTH_REQUIRED' });
    state.account.stepUpVerifiedAt = new Date();
    await expect(guardedMutation('orders:refund')).resolves.toMatchObject({ ok: true });
  });

  it('returns 403 from admin order APIs and staff order status for vendor sessions', async () => {
    state.account = vendor;
    const invoice = await getInvoice(new Request('http://test/invoice'), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    const dispatch = await dispatchOrder(new Request('http://test/dispatch', {
      method: 'POST',
      body: JSON.stringify({ order_id: ORDER_ID }),
    }));
    const mtoHarvest = await recordAdminMtoHarvest(new Request('http://test/mto-harvest', {
      method: 'POST',
      body: JSON.stringify({ order_id: ORDER_ID, order_item_id: ORDER_ID }),
    }));
    expect([invoice.status, dispatch.status, mtoHarvest.status]).toEqual([403, 403, 403]);
  });

  it('does not let a vendor read another customer order through the status API', async () => {
    state.account = vendor;
    const response = await getOrderStatus(new Request('http://test/status'), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(response.status).toBe(403);
  });

  it('allows inventory:adjust-only staff into Stock & Batches while keeping vendors out', async () => {
    state.account = { vendorId: null, permissions: ['inventory:adjust'] };
    await expect(
      requireAnyPermission(['products:read', 'inventory:adjust']),
    ).resolves.toBeDefined();
    state.account = vendor;
    await expect(
      requireAnyPermission(['products:read', 'inventory:adjust']),
    ).rejects.toThrow('FORBIDDEN');
  });

  it('keeps sidebar nav items aligned with partial custom permissions across Admin, Staff & Vendor consoles', async () => {
    const invOnly = new Set<Permission>(['inventory:adjust']);
    const adminHrefs = buildAdminNavGroups(invOnly).flatMap((g) => g.items.map((i) => i.href));
    const staffHrefs = buildStaffNavGroups(invOnly).flatMap((g) => g.items.map((i) => i.href));
    expect(adminHrefs).toContain('/admin/inventory');
    expect(adminHrefs).toContain('/admin/guide');
    expect(staffHrefs).toContain('/admin/inventory');
    expect(staffHrefs).toContain('/admin/guide');
    expect(adminHrefs).not.toContain('/admin/orders');

    const vendorProductsOnly = new Set<Permission>(['products:read', 'products:write']);
    const vendorHrefs = buildVendorNavGroups(vendorProductsOnly).flatMap((g) =>
      g.items.map((i) => i.href),
    );
    expect(vendorHrefs).toContain('/vendor/products');
    expect(vendorHrefs).toContain('/vendor/media');
    expect(vendorHrefs).not.toContain('/vendor/orders');
    expect(vendorHrefs).not.toContain('/vendor/payouts');
    expect(vendorHrefs).not.toContain('/admin/guide');

    state.account = { vendorId: 'vendor-1', permissions: ['media:manage'] };
    await expect(requireAnyVendorScope(['products:read', 'media:manage'])).resolves.toMatchObject({
      vendorId: 'vendor-1',
    });
    state.account = fulfillmentStaff;
    await expect(requireAnyVendorScope(['products:read', 'media:manage'])).rejects.toThrow(
      'VENDOR_SCOPE_REQUIRED',
    );
  });

  it('gates Delivery Zones (/admin/shipping & shipping APIs) strictly to platform shipping:manage staff', async () => {
    const shippingAdminHrefs = buildAdminNavGroups(new Set<Permission>(['shipping:manage'])).flatMap(
      (g) => g.items.map((i) => i.href),
    );
    expect(shippingAdminHrefs).toContain('/admin/shipping');

    const supportHrefs = buildAdminNavGroups(
      new Set<Permission>(ROLE_TEMPLATES.customer_support!.permissions),
    ).flatMap((g) => g.items.map((i) => i.href));
    expect(supportHrefs).not.toContain('/admin/shipping');

    // Vendor and non-shipping staff get 403 before Zod validation
    state.account = vendor;
    const vendorRadius = await getShippingRadius(
      new Request('http://test/api/admin/shipping/radius?pincode=500081&radius_km=10'),
    );
    const vendorPost = await upsertShippingPincodes(
      new Request('http://test/api/admin/shipping/pincodes', {
        method: 'POST',
        body: JSON.stringify({ pincodes: [{ pincode: '500081' }] }),
      }),
    );
    const vendorRulesGet = await getShippingRules();
    const vendorRulesPut = await updateShippingRules(
      new Request('http://test/api/admin/shipping/rules', {
        method: 'PUT',
        body: JSON.stringify({ bad: true }),
      }),
    );
    expect([
      vendorRadius.status,
      vendorPost.status,
      vendorRulesGet.status,
      vendorRulesPut.status,
    ]).toEqual([403, 403, 403, 403]);

    // Unauthenticated gets 401 before Zod validation
    state.account = null;
    const unauthRulesPut = await updateShippingRules(
      new Request('http://test/api/admin/shipping/rules', {
        method: 'PUT',
        body: JSON.stringify({ bad: true }),
      }),
    );
    expect(unauthRulesPut.status).toBe(401);

    state.account = { vendorId: null, permissions: ['orders:read'] };
    const noPermRadius = await getShippingRadius(
      new Request('http://test/api/admin/shipping/radius?q=5000'),
    );
    const noPermRulesPut = await updateShippingRules(
      new Request('http://test/api/admin/shipping/rules', {
        method: 'PUT',
        body: JSON.stringify({ bad: true }),
      }),
    );
    expect([noPermRadius.status, noPermRulesPut.status]).toEqual([403, 403]);

    // Platform staff with shipping:manage succeeds on autocomplete lookup and rules read
    state.account = fulfillmentStaff;
    const allowedSearch = await getShippingRadius(
      new Request('http://test/api/admin/shipping/radius?q=500081'),
    );
    const allowedRules = await getShippingRules();
    expect([allowedSearch.status, allowedRules.status]).toEqual([200, 200]);
  });
});
