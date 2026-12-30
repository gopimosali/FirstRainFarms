import { beforeEach, describe, expect, it, vi } from 'vitest';

const ORDER_ID = '00000000-0000-4000-8000-000000000111';
const OWNER_USER_ID = '00000000-0000-4000-8000-000000000222';
const OTHER_USER_ID = '00000000-0000-4000-8000-000000000333';

interface MockOrderRow {
  id: string;
  orderNumber: string;
  userId: string | null;
  paymentStatus: string;
  paymentMethod: string | null;
  fulfillmentStatus: string;
  razorpayOrderId: string | null;
  amountDuePaise: number;
  attributionJson: Record<string, unknown> | null;
  createdAt: Date;
}

const mockState = vi.hoisted(() => ({
  sessionUserId: null as string | null,
  guestCookieOrderId: null as string | null,
  order: null as MockOrderRow | null,
  reservationExpired: false,
  outboxInserts: [] as Array<Record<string, unknown>>,
  flushMock: vi.fn(),
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === 'frf_guest_order' && mockState.guestCookieOrderId
        ? { value: mockState.guestCookieOrderId }
        : undefined,
  }),
}));

vi.mock('@/lib/auth/guards', () => ({
  getFreshSessionWithPermissions: async () =>
    mockState.sessionUserId ? { user: { id: mockState.sessionUserId } } : null,
  verifyGuestCookieValue: (val: string) => val,
}));

vi.mock('@/lib/env', () => ({
  getGuestCookieSecrets: () => ({ current: 'test-secret', previous: [] }),
}));

vi.mock('@/lib/security/rate-limit', () => ({
  checkSlidingLimit: async () => ({ allowed: true, unavailable: false }),
}));

vi.mock('@/lib/checkout/manual-payment-window', () => ({
  loadOrderManualPaymentWindow: async () => ({
    canPayViaUpi: !mockState.reservationExpired,
    reservationExpired: mockState.reservationExpired,
    reservationExpiresAt: new Date(Date.now() + 3_600_000),
  }),
}));

vi.mock('@/lib/notifications/outbox-dispatcher', () => ({
  scheduleOutboxFlush: mockState.flushMock,
}));

vi.mock('@/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db')>();
  const makeSelect = () => ({
    from: () => ({
      where: () => ({
        limit: async () => (mockState.order ? [mockState.order] : []),
      }),
    }),
  });

  const db = {
    select: makeSelect,
    transaction: async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const tx = {
        execute: async () => undefined,
        select: makeSelect,
        update: () => ({
          set: (values: Partial<MockOrderRow>) => ({
            where: async () => {
              if (mockState.order) {
                mockState.order = {
                  ...mockState.order,
                  ...values,
                };
              }
            },
          }),
        }),
        insert: () => ({
          values: (row: Record<string, unknown>) => ({
            returning: async () => {
              const id = `ev-${mockState.outboxInserts.length + 1}`;
              mockState.outboxInserts.push(row);
              return [{ id }];
            },
          }),
        }),
      };
      return fn(tx);
    },
  };
  return { ...actual, getDb: () => db };
});

const { POST } = await import('./route');

function makeRequest(body: unknown) {
  return new Request(`http://localhost/api/orders/${ORDER_ID}/manual-payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/orders/[id]/manual-payment', () => {
  beforeEach(() => {
    mockState.sessionUserId = OWNER_USER_ID;
    mockState.guestCookieOrderId = null;
    mockState.reservationExpired = false;
    mockState.outboxInserts = [];
    mockState.flushMock.mockClear();
    mockState.order = {
      id: ORDER_ID,
      orderNumber: 'FRF-2026-000901',
      userId: OWNER_USER_ID,
      paymentStatus: 'PENDING',
      paymentMethod: 'MANUAL_UPI',
      fulfillmentStatus: 'UNFULFILLED',
      razorpayOrderId: null,
      amountDuePaise: 5900,
      attributionJson: {},
      createdAt: new Date(),
    };
  });

  it('enforces ownership BEFORE body validation (403 before 400)', async () => {
    mockState.sessionUserId = OTHER_USER_ID;
    const res = await POST(makeRequest({ invalid: true }), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(res.status).toBe(403);
  });

  it('supports 1-tap mark_paid, reset_to_pay, allows recovery after accidental tap, and caps alerts at 2', async () => {
    // 1. Tap "I Have Paid" (accidental tap #1)
    const res1 = await POST(makeRequest({ action: 'mark_paid', payment_channel: 'MANUAL_UPI' }), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(res1.status).toBe(200);
    const json1 = (await res1.json()) as {
      ok: boolean;
      action: string;
      manual_payment_marked_paid: boolean;
      utr_submitted: string | null;
    };
    expect(json1).toMatchObject({
      ok: true,
      action: 'mark_paid',
      manual_payment_marked_paid: true,
      utr_submitted: null,
    });
    expect(mockState.order?.paymentStatus).toBe('PENDING');
    expect(mockState.order?.attributionJson?.manual_payment_marked_paid).toBe(true);
    expect(mockState.order?.attributionJson?.manual_payment_alert_count).toBe(1);
    expect(mockState.outboxInserts).toHaveLength(1);
    expect(mockState.flushMock).toHaveBeenCalledTimes(1);

    // 2. Tap "Reset to Pay"
    const res2 = await POST(makeRequest({ action: 'reset_to_pay' }), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(res2.status).toBe(200);
    const json2 = (await res2.json()) as {
      ok: boolean;
      action: string;
      manual_payment_marked_paid: boolean;
    };
    expect(json2).toMatchObject({
      ok: true,
      action: 'reset_to_pay',
      manual_payment_marked_paid: false,
    });
    expect(mockState.order?.attributionJson?.manual_payment_marked_paid).toBeUndefined();
    expect(mockState.order?.attributionJson?.manual_payment_alert_count).toBe(1);
    expect(mockState.outboxInserts).toHaveLength(1);

    // 3. Tap "I Have Paid" after real payment -> emits 2nd alert (so accidental reset doesn't silence staff)
    const res3 = await POST(makeRequest({ action: 'mark_paid' }), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(res3.status).toBe(200);
    expect(mockState.order?.attributionJson?.manual_payment_marked_paid).toBe(true);
    expect(mockState.order?.attributionJson?.manual_payment_alert_count).toBe(2);
    expect(mockState.outboxInserts).toHaveLength(2);
    expect(mockState.flushMock).toHaveBeenCalledTimes(2);

    // 4. Reset + mark paid a 3rd time -> hard-capped at 2 alerts so toggling can never spam staff
    await POST(makeRequest({ action: 'reset_to_pay' }), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    const res4 = await POST(makeRequest({ action: 'mark_paid' }), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(res4.status).toBe(200);
    expect(mockState.order?.attributionJson?.manual_payment_marked_paid).toBe(true);
    expect(mockState.outboxInserts).toHaveLength(2);
    expect(mockState.flushMock).toHaveBeenCalledTimes(2);
  });

  it('blocks reset_to_pay and mark_paid once staff confirms payment as PAID', async () => {
    mockState.order!.paymentStatus = 'PAID';

    const resetRes = await POST(makeRequest({ action: 'reset_to_pay' }), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(resetRes.status).toBe(422);
    const resetJson = (await resetRes.json()) as { code?: string };
    expect(resetJson.code).toBe('PAYMENT_STATUS_LOCKED');

    const markRes = await POST(makeRequest({ action: 'mark_paid' }), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(markRes.status).toBe(422);
  });

  it('rejects Razorpay orders and expired payment windows cleanly', async () => {
    mockState.order!.razorpayOrderId = 'order_Rzp123456';
    const rzpRes = await POST(makeRequest({ action: 'mark_paid' }), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(rzpRes.status).toBe(422);

    mockState.order!.razorpayOrderId = null;
    mockState.reservationExpired = true;
    const expRes = await POST(makeRequest({ action: 'mark_paid' }), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(expRes.status).toBe(422);
    const expJson = (await expRes.json()) as { code?: string };
    expect(expJson.code).toBe('RESERVATION_EXPIRED');

    mockState.reservationExpired = false;
    mockState.order!.fulfillmentStatus = 'CANCELLED';
    const cancelRes = await POST(makeRequest({ action: 'mark_paid' }), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(cancelRes.status).toBe(422);
    const cancelJson = (await cancelRes.json()) as { code?: string };
    expect(cancelJson.code).toBe('ORDER_CANCELLED');
  });
});
