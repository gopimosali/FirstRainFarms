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
const { POST: createReview } = await import('@/app/api/reviews/route');
const { PATCH: updateReview } = await import('@/app/api/reviews/[id]/route');
const { POST: toggleHelpfulReview } = await import('@/app/api/reviews/[id]/helpful/route');
const { POST: moderateReviewApi } = await import('@/app/api/admin/reviews/[id]/moderate/route');
const { POST: vendorReplyReviewApi } = await import('@/app/api/vendor/reviews/[id]/reply/route');
const { GET: exportSeasonalInterest } = await import(
  '@/app/api/admin/seasonal-interest/export/route'
);
const { POST: notifySeasonalInterest } = await import(
  '@/app/api/admin/seasonal-interest/notify/route'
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
    expect(adminHrefs).not.toContain('/admin/reviews');

    const revModOnly = new Set<Permission>(['reviews:moderate']);
    const revAdminHrefs = buildAdminNavGroups(revModOnly).flatMap((g) => g.items.map((i) => i.href));
    const revStaffHrefs = buildStaffNavGroups(revModOnly).flatMap((g) => g.items.map((i) => i.href));
    expect(revAdminHrefs).toContain('/admin/reviews');
    expect(revStaffHrefs).toContain('/admin/reviews');

    const vendorProductsOnly = new Set<Permission>(['products:read', 'products:write']);
    const vendorHrefs = buildVendorNavGroups(vendorProductsOnly).flatMap((g) =>
      g.items.map((i) => i.href),
    );
    expect(vendorHrefs).toContain('/vendor/products');
    expect(vendorHrefs).toContain('/vendor/media');
    expect(vendorHrefs).toContain('/vendor/reviews');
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

  it('enforces auth-before-validation and strict platform vs vendor boundaries across review APIs', async () => {
    // Unauthenticated calls always get 401 before Zod validation
    state.account = null;
    const unauthCreate = await createReview(
      new Request('http://test/api/reviews', { method: 'POST', body: JSON.stringify({ bad: true }) }),
    );
    const unauthEdit = await updateReview(
      new Request('http://test/api/reviews/bad-id', { method: 'PATCH', body: JSON.stringify({}) }),
      { params: Promise.resolve({ id: 'bad-id' }) },
    );
    const unauthHelpful = await toggleHelpfulReview(
      new Request('http://test/api/reviews/bad-id/helpful', { method: 'POST' }),
      { params: Promise.resolve({ id: 'bad-id' }) },
    );
    const unauthMod = await moderateReviewApi(
      new Request('http://test/api/admin/reviews/bad-id/moderate', {
        method: 'POST',
        body: JSON.stringify({ status: 'INVALID' }),
      }),
      { params: Promise.resolve({ id: 'bad-id' }) },
    );
    const unauthVendorReply = await vendorReplyReviewApi(
      new Request('http://test/api/vendor/reviews/bad-id/reply', {
        method: 'POST',
        body: JSON.stringify({ vendor_reply: 'x' }),
      }),
      { params: Promise.resolve({ id: 'bad-id' }) },
    );
    expect([
      unauthCreate.status,
      unauthEdit.status,
      unauthHelpful.status,
      unauthMod.status,
      unauthVendorReply.status,
    ]).toEqual([401, 401, 401, 401, 401]);

    // Vendors can NEVER moderate reviews (403 before validation)
    state.account = vendor;
    const vendorMod = await moderateReviewApi(
      new Request('http://test/api/admin/reviews/bad-id/moderate', {
        method: 'POST',
        body: JSON.stringify({ status: 'HIDDEN' }),
      }),
      { params: Promise.resolve({ id: 'bad-id' }) },
    );
    expect(vendorMod.status).toBe(403);

    // Staff without reviews:moderate cannot moderate reviews, and staff cannot hit vendor reply endpoint
    state.account = fulfillmentStaff;
    const staffMod = await moderateReviewApi(
      new Request('http://test/api/admin/reviews/bad-id/moderate', {
        method: 'POST',
        body: JSON.stringify({ status: 'PUBLISHED' }),
      }),
      { params: Promise.resolve({ id: 'bad-id' }) },
    );
    const staffVendorReply = await vendorReplyReviewApi(
      new Request('http://test/api/vendor/reviews/bad-id/reply', {
        method: 'POST',
        body: JSON.stringify({ vendor_reply: 'Staff trying vendor reply' }),
      }),
      { params: Promise.resolve({ id: 'bad-id' }) },
    );
    expect([staffMod.status, staffVendorReply.status]).toEqual([403, 403]);
  });

  it('guards Seasonal Interest PII export (customers:read) and notifications (promotions:manage) strictly to platform staff', async () => {
    // Sidebar nav parity: visible only with customers:read
    const supportNav = buildAdminNavGroups(
      new Set<Permission>(ROLE_TEMPLATES.customer_support!.permissions),
    ).flatMap((g) => g.items.map((i) => i.href));
    const catalogNav = buildAdminNavGroups(
      new Set<Permission>(ROLE_TEMPLATES.catalog_manager!.permissions),
    ).flatMap((g) => g.items.map((i) => i.href));
    expect(supportNav).toContain('/admin/seasonal-interest');
    expect(catalogNav).not.toContain('/admin/seasonal-interest');

    // Unauthenticated gets 401 before validation
    state.account = null;
    const unauthExport = await exportSeasonalInterest(
      new Request('http://test/api/admin/seasonal-interest/export?product_id=bad'),
    );
    const unauthNotify = await notifySeasonalInterest(
      new Request('http://test/api/admin/seasonal-interest/notify', {
        method: 'POST',
        body: JSON.stringify({ product_id: 'bad' }),
      }),
    );
    expect([unauthExport.status, unauthNotify.status]).toEqual([401, 401]);

    // Vendor accounts are blocked from both endpoints (403 before validation)
    state.account = vendor;
    const vendorExport = await exportSeasonalInterest(
      new Request('http://test/api/admin/seasonal-interest/export?product_id=bad'),
    );
    const vendorNotify = await notifySeasonalInterest(
      new Request('http://test/api/admin/seasonal-interest/notify', {
        method: 'POST',
        body: JSON.stringify({ product_id: 'bad' }),
      }),
    );
    expect([vendorExport.status, vendorNotify.status]).toEqual([403, 403]);

    // Customer support (customers:read, no promotions:manage) reaches validation on export (400 on bad UUID) but is blocked on notify (403)
    state.account = {
      vendorId: null,
      permissions: ROLE_TEMPLATES.customer_support!.permissions,
    };
    const supportExportBadId = await exportSeasonalInterest(
      new Request('http://test/api/admin/seasonal-interest/export?product_id=bad'),
    );
    const supportNotify = await notifySeasonalInterest(
      new Request('http://test/api/admin/seasonal-interest/notify', {
        method: 'POST',
        body: JSON.stringify({ product_id: 'bad' }),
      }),
    );
    expect([supportExportBadId.status, supportNotify.status]).toEqual([400, 403]);

    // Marketing manager (promotions:manage, no customers:read) is blocked on PII export (403) but reaches validation on notify (400 on bad UUID)
    state.account = {
      vendorId: null,
      permissions: ROLE_TEMPLATES.marketing_manager!.permissions,
    };
    const marketingExport = await exportSeasonalInterest(
      new Request('http://test/api/admin/seasonal-interest/export?product_id=bad'),
    );
    const marketingNotifyBadId = await notifySeasonalInterest(
      new Request('http://test/api/admin/seasonal-interest/notify', {
        method: 'POST',
        body: JSON.stringify({ product_id: 'bad' }),
      }),
    );
    expect([marketingExport.status, marketingNotifyBadId.status]).toEqual([403, 400]);
  });
});
