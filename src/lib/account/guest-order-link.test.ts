import { beforeEach, describe, expect, it, vi } from 'vitest';

interface MockUser {
  id: string;
  name: string;
  email: string | null;
  emailVerified: boolean;
  emailIsSynthetic: boolean;
  phoneE164: string | null;
  phoneNumberVerified: boolean;
  status: string;
}

interface MockGuestOrder {
  id: string;
  customerName: string;
  customerPhoneE164: string;
  shippingAddressJson: Record<string, unknown>;
  attributionJson: Record<string, unknown> | null;
  paymentStatus: string;
  fulfillmentStatus: string;
}

interface MockExistingAddress {
  id: string;
  recipientName: string;
  line1: string;
  pincode: string;
  isDefault: boolean;
}

const state = vi.hoisted(() => ({
  user: null as MockUser | null,
  guestOrders: [] as MockGuestOrder[],
  existingAddresses: [] as MockExistingAddress[],
  linkedOrderIds: [] as string[],
  updatedUserName: null as string | null,
  insertedAddresses: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db')>();

  const makeSelect = () => ({
    from: (table: unknown) => ({
      where: () => {
        let rows: unknown[] = [];
        if (table === actual.schema.users) {
          rows = state.user ? [state.user] : [];
        } else if (table === actual.schema.orders) {
          rows = state.guestOrders;
        } else if (table === actual.schema.customerAddresses) {
          rows = state.existingAddresses;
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
    execute: async () => ({ rows: [] }),
    select: makeSelect,
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: () => {
          if (table === actual.schema.orders) {
            state.linkedOrderIds.push(...state.guestOrders.map((o) => o.id));
            return {
              returning: async () => state.guestOrders.map((o) => ({ id: o.id })),
            };
          }
          if (table === actual.schema.users && typeof values.name === 'string') {
            state.updatedUserName = values.name;
          }
          return Promise.resolve([]);
        },
      }),
    }),
    insert: (table: unknown) => ({
      values: async (val: Record<string, unknown>) => {
        if (table === actual.schema.customerAddresses) {
          state.insertedAddresses.push(val);
        }
      },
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

const { linkGuestOrdersAndAddressesForUser } = await import('./guest-order-link');

function makeUser(overrides: Partial<MockUser> = {}): MockUser {
  return {
    id: 'user-1',
    name: 'First Rain Customer',
    email: '919876543210@phone.firstrainfarms.internal',
    emailVerified: false,
    emailIsSynthetic: true,
    phoneE164: '+919876543210',
    phoneNumberVerified: true,
    status: 'ACTIVE',
    ...overrides,
  };
}

function makeOrder(overrides: Partial<MockGuestOrder> = {}): MockGuestOrder {
  return {
    id: 'order-1',
    customerName: 'Asha Reddy',
    customerPhoneE164: '+919876543210',
    shippingAddressJson: {
      line1: '12-3-45 Jubilee Hills',
      line2: 'Road No 36',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500033',
    },
    attributionJson: {
      guest_account_requested: true,
      guest_address_label: 'Office',
    },
    paymentStatus: 'PENDING',
    fulfillmentStatus: 'UNFULFILLED',
    ...overrides,
  };
}

beforeEach(() => {
  state.user = makeUser();
  state.guestOrders = [makeOrder()];
  state.existingAddresses = [];
  state.linkedOrderIds = [];
  state.updatedUserName = null;
  state.insertedAddresses = [];
});

describe('linkGuestOrdersAndAddressesForUser', () => {
  it('links guest orders, upgrades placeholder name, and saves opted-in address as default', async () => {
    const res = await linkGuestOrdersAndAddressesForUser('user-1');

    expect(res).toEqual({ linkedOrders: 1, savedAddresses: 1 });
    expect(state.linkedOrderIds).toEqual(['order-1']);
    expect(state.updatedUserName).toBe('Asha Reddy');
    expect(state.insertedAddresses).toHaveLength(1);
    expect(state.insertedAddresses[0]).toMatchObject({
      userId: 'user-1',
      label: 'Office',
      recipientName: 'Asha Reddy',
      phoneE164: '+919876543210',
      line1: '12-3-45 Jubilee Hills',
      pincode: '500033',
      isDefault: true,
    });
  });

  it('refuses to link anything when user has neither verified email nor verified phone', async () => {
    state.user = makeUser({
      email: 'unverified@gmail.com',
      emailIsSynthetic: false,
      emailVerified: false,
      phoneNumberVerified: false,
    });

    const res = await linkGuestOrdersAndAddressesForUser('user-1');
    expect(res).toEqual({ linkedOrders: 0, savedAddresses: 0 });
    expect(state.linkedOrderIds).toEqual([]);
    expect(state.insertedAddresses).toEqual([]);
  });

  it('links orders but does NOT save address when guest opted out or when order was cancelled/expired', async () => {
    state.guestOrders = [
      makeOrder({
        id: 'order-optout',
        attributionJson: { guest_account_requested: false },
      }),
      makeOrder({
        id: 'order-cancelled',
        fulfillmentStatus: 'CANCELLED',
        attributionJson: { guest_account_requested: true },
      }),
      makeOrder({
        id: 'order-expired',
        paymentStatus: 'EXPIRED',
        attributionJson: { guest_account_requested: true },
      }),
    ];

    const res = await linkGuestOrdersAndAddressesForUser('user-1');
    expect(res).toEqual({ linkedOrders: 3, savedAddresses: 0 });
    expect(state.insertedAddresses).toEqual([]);
  });

  it('deduplicates against existing saved addresses and preserves existing default', async () => {
    state.user = makeUser({
      name: 'Asha Reddy',
      email: 'asha@gmail.com',
      emailIsSynthetic: false,
      emailVerified: true,
    });
    state.existingAddresses = [
      {
        id: 'addr-existing',
        recipientName: 'Asha Reddy',
        line1: '12-3-45 Jubilee Hills',
        pincode: '500033',
        isDefault: true,
      },
    ];
    state.guestOrders = [
      makeOrder({ id: 'order-dup' }),
      makeOrder({
        id: 'order-new',
        shippingAddressJson: {
          line1: 'Plot 88, Madhapur',
          city: 'Hyderabad',
          state: 'Telangana',
          pincode: '500081',
        },
        attributionJson: { guest_account_requested: true, guest_address_label: 'Parents' },
      }),
    ];

    const res = await linkGuestOrdersAndAddressesForUser('user-1');
    expect(res).toEqual({ linkedOrders: 2, savedAddresses: 1 });
    expect(state.updatedUserName).toBeNull();
    expect(state.insertedAddresses).toHaveLength(1);
    expect(state.insertedAddresses[0]).toMatchObject({
      label: 'Parents',
      line1: 'Plot 88, Madhapur',
      isDefault: false,
    });
  });
});
