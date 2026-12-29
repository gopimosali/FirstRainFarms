import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isSameAddressFingerprint,
  MAX_SAVED_ADDRESSES,
  normalizeAddressPhone,
  saveAddressSchema,
} from './addresses';

interface MockAddressRow {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phoneE164: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const state = vi.hoisted(() => ({
  session: null as {
    user: {
      id: string;
      name: string;
      email: string | null;
      emailVerified: boolean;
      emailIsSynthetic: boolean;
      phoneE164: string | null;
      vendorId: string | null;
      status: string;
      twoFactorEnabled: boolean;
    };
    permissions: Set<string>;
  } | null,
  addresses: [] as MockAddressRow[],
  lastOrder: null as {
    customerName: string;
    customerPhoneE164: string;
    destinationCountryCode: string;
    shippingAddressJson: Record<string, unknown>;
  } | null,
  rateAllowed: true,
  nextId: 1,
}));

vi.mock('@/lib/auth/guards', () => ({
  getFreshSessionWithPermissions: async () => state.session,
}));

vi.mock('@/lib/security/rate-limit', () => ({
  checkSlidingLimit: async () => ({ allowed: state.rateAllowed, unavailable: false }),
}));

vi.mock('@/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db')>();

  const makeSelect = () => ({
    from: (table: unknown) => ({
      where: () => {
        let rows: unknown[] = [];
        if (table === actual.schema.customerAddresses) {
          rows = state.addresses
            .filter((a) => !state.session || a.userId === state.session.user.id)
            .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
        } else if (table === actual.schema.orders) {
          rows = state.lastOrder ? [state.lastOrder] : [];
        }
        const resolved = Promise.resolve(rows);
        return {
          orderBy: () => ({
            limit: () => resolved,
            then: resolved.then.bind(resolved),
          }),
          limit: () => resolved,
          then: resolved.then.bind(resolved),
        };
      },
    }),
  });

  const tx = {
    execute: async () => ({ rows: [] }),
    select: makeSelect,
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: () => {
          if (table === actual.schema.customerAddresses) {
            if (Object.keys(values).length <= 2 && values.isDefault === false) {
              for (const row of state.addresses) {
                if (row.userId === state.session?.user.id) row.isDefault = false;
              }
              return Promise.resolve([]);
            }
            const target = state.addresses.find((a) => a.userId === state.session?.user.id);
            if (!target) {
              return { returning: async () => [] };
            }
            Object.assign(target, values);
            return {
              returning: async () => [target],
              then: (res: (v: unknown[]) => void) => res([target]),
            };
          }
          return { returning: async () => [] };
        },
      }),
    }),
    insert: (table: unknown) => ({
      values: (values: Record<string, unknown>) => ({
        returning: async () => {
          if (table === actual.schema.customerAddresses) {
            const now = new Date();
            const row: MockAddressRow = {
              id: `00000000-0000-4000-8000-00000000000${state.nextId++}`,
              userId: values.userId as string,
              label: values.label as string,
              recipientName: values.recipientName as string,
              phoneE164: values.phoneE164 as string,
              line1: values.line1 as string,
              line2: (values.line2 as string | null) ?? null,
              landmark: (values.landmark as string | null) ?? null,
              city: values.city as string,
              state: values.state as string,
              pincode: values.pincode as string,
              isDefault: Boolean(values.isDefault),
              createdAt: now,
              updatedAt: now,
            };
            state.addresses.push(row);
            return [row];
          }
          return [];
        },
      }),
    }),
    delete: (table: unknown) => ({
      where: () => ({
        returning: async () => {
          if (table === actual.schema.customerAddresses) {
            const idx = state.addresses.findIndex((a) => a.userId === state.session?.user.id);
            if (idx === -1) return [];
            const [removed] = state.addresses.splice(idx, 1);
            return [{ id: removed!.id, isDefault: removed!.isDefault }];
          }
          return [];
        },
      }),
    }),
  };

  return {
    ...actual,
    getDb: () => ({
      select: makeSelect,
      transaction: async <T>(fn: (t: typeof tx) => Promise<T>): Promise<T> => fn(tx),
    }),
  };
});

const { GET: getAddresses, POST: createAddress } = await import(
  '@/app/api/account/addresses/route'
);
const { PATCH: updateAddress, DELETE: deleteAddress } = await import(
  '@/app/api/account/addresses/[id]/route'
);

const ADDR_ID = '00000000-0000-4000-8000-000000000099';

function makeSession(overrides: Partial<NonNullable<typeof state.session>['user']> = {}) {
  return {
    user: {
      id: 'user-1',
      name: 'Asha Reddy',
      email: 'asha@gmail.com',
      emailVerified: true,
      emailIsSynthetic: false,
      phoneE164: '+919876543210',
      vendorId: null,
      status: 'ACTIVE',
      twoFactorEnabled: false,
      ...overrides,
    },
    permissions: new Set<string>(),
  };
}

function makeAddressRow(overrides: Partial<MockAddressRow> = {}): MockAddressRow {
  const now = new Date();
  return {
    id: ADDR_ID,
    userId: 'user-1',
    label: 'Home',
    recipientName: 'Asha Reddy',
    phoneE164: '+919876543210',
    line1: '12-3-45 Jubilee Hills',
    line2: 'Road No 36',
    landmark: null,
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500033',
    isDefault: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

beforeEach(() => {
  state.session = null;
  state.addresses = [];
  state.lastOrder = null;
  state.rateAllowed = true;
  state.nextId = 1;
});

describe('Address validation helpers', () => {
  it('normalizes Indian & international phones and compares address fingerprints case-insensitively', () => {
    expect(normalizeAddressPhone('98765 43210')).toBe('+919876543210');
    expect(normalizeAddressPhone('+1 (415) 555-1234')).toBe('+14155551234');
    expect(() => normalizeAddressPhone('123')).toThrow();

    expect(
      isSameAddressFingerprint(
        { recipientName: 'Asha  Reddy', line1: '12-3-45 Jubilee Hills', pincode: '500033' },
        { recipientName: 'asha reddy', line1: '12-3-45   jubilee hills ', pincode: '500033' },
      ),
    ).toBe(true);
    expect(
      saveAddressSchema.safeParse({
        label: 'Home',
        recipient_name: 'Asha',
        phone: '9876543210',
        line1: '12-3-45 Main Rd',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500033',
      }).success,
    ).toBe(true);
  });
});

describe('/api/account/addresses routes', () => {
  it('rejects unauthenticated requests with 401 before validation', async () => {
    const g = await getAddresses();
    const p = await createAddress(
      new Request('http://test/api/account/addresses', {
        method: 'POST',
        body: JSON.stringify({ bad: true }),
      }),
    );
    const patch = await updateAddress(
      new Request(`http://test/api/account/addresses/${ADDR_ID}`, {
        method: 'PATCH',
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: ADDR_ID }) },
    );
    const del = await deleteAddress(
      new Request(`http://test/api/account/addresses/${ADDR_ID}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: ADDR_ID }) },
    );
    expect([g.status, p.status, patch.status, del.status]).toEqual([401, 401, 401, 401]);
  });

  it('returns non-synthetic profile, strips placeholder name, and includes last_order_shipping', async () => {
    state.session = makeSession({
      name: 'First Rain Customer',
      email: '919876543210@phone.firstrainfarms.internal',
      emailIsSynthetic: true,
    });
    state.lastOrder = {
      customerName: 'Asha Reddy',
      customerPhoneE164: '+919876543210',
      destinationCountryCode: 'IN',
      shippingAddressJson: {
        line1: 'Plot 14, Madhapur',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500081',
      },
    };

    const res = await getAddresses();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      ok: true,
      profile: { name: '', email: null, phone_e164: '+919876543210' },
      addresses: [],
      last_order_shipping: {
        recipient_name: 'Asha Reddy',
        line1: 'Plot 14, Madhapur',
        pincode: '500081',
      },
    });
  });

  it('auto-sets the first saved address as default, deduplicates matching checkout saves, and enforces cap', async () => {
    state.session = makeSession();

    const first = await createAddress(
      new Request('http://test/api/account/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: 'Home',
          recipient_name: 'Asha Reddy',
          phone: '9876543210',
          line1: '12-3-45 Jubilee Hills',
          city: 'Hyderabad',
          state: 'Telangana',
          pincode: '500033',
          is_default: false,
        }),
      }),
    );
    expect(first.status).toBe(201);
    const firstJson = (await first.json()) as { address: { is_default: boolean } };
    expect(firstJson.address.is_default).toBe(true);

    // Matching fingerprint with upsert_matching=true deduplicates instead of duplicating
    const dup = await createAddress(
      new Request('http://test/api/account/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: 'Office',
          recipient_name: 'asha reddy',
          phone: '9876543210',
          line1: '12-3-45 Jubilee Hills',
          city: 'Hyderabad',
          state: 'Telangana',
          pincode: '500033',
          upsert_matching: true,
        }),
      }),
    );
    expect(dup.status).toBe(200);
    await expect(dup.json()).resolves.toMatchObject({
      ok: true,
      deduplicated: true,
      address: { label: 'Office' },
    });
    expect(state.addresses).toHaveLength(1);

    // Re-saving from checkout with default label "Home" preserves existing custom label "Office"
    const preserveLabel = await createAddress(
      new Request('http://test/api/account/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: 'Home',
          recipient_name: 'Asha Reddy',
          phone: '9876543210',
          line1: '12-3-45 Jubilee Hills',
          line2: 'Floor 4',
          city: 'Hyderabad',
          state: 'Telangana',
          pincode: '500033',
          upsert_matching: true,
        }),
      }),
    );
    expect(preserveLabel.status).toBe(200);
    await expect(preserveLabel.json()).resolves.toMatchObject({
      ok: true,
      deduplicated: true,
      address: { label: 'Office', line2: 'Floor 4' },
    });

    // Enforce MAX_SAVED_ADDRESSES limit
    state.addresses = Array.from({ length: MAX_SAVED_ADDRESSES }, (_, idx) =>
      makeAddressRow({
        id: `00000000-0000-4000-8000-0000000000${String(idx + 10)}`,
        line1: `House ${idx + 1}`,
        isDefault: idx === 0,
      }),
    );
    const overCap = await createAddress(
      new Request('http://test/api/account/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: 'Extra',
          recipient_name: 'Asha Reddy',
          phone: '9876543210',
          line1: 'House 999',
          city: 'Hyderabad',
          state: 'Telangana',
          pincode: '500033',
        }),
      }),
    );
    expect(overCap.status).toBe(422);
  });

  it('promotes the next remaining address to default when deleting the default address', async () => {
    state.session = makeSession();
    state.addresses = [
      makeAddressRow({ id: ADDR_ID, label: 'Home', isDefault: true }),
      makeAddressRow({
        id: '00000000-0000-4000-8000-000000000088',
        label: 'Office',
        isDefault: false,
      }),
    ];

    const res = await deleteAddress(
      new Request(`http://test/api/account/addresses/${ADDR_ID}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: ADDR_ID }) },
    );
    expect(res.status).toBe(200);
    expect(state.addresses).toHaveLength(1);
    expect(state.addresses[0]!.isDefault).toBe(true);
  });
});
