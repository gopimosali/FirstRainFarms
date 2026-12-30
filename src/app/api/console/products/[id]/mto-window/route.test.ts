import { beforeEach, describe, expect, it, vi } from 'vitest';

const PRODUCT_ID = '00000000-0000-4000-8000-000000000501';
const VARIANT_ID_1 = '00000000-0000-4000-8000-000000000601';
const USER_ID = '00000000-0000-4000-8000-000000000701';
const VENDOR_ID = '00000000-0000-4000-8000-000000000801';

interface MockSession {
  user: { id: string; vendorId: string | null };
  permissions: Set<string>;
}

const mockState = vi.hoisted(() => ({
  session: null as MockSession | null,
  productFound: true,
  mtoVariants: [] as Array<{ id: string; isActive: boolean }>,
  openWindows: [] as Array<{ id: string; capacity: number; reserved: number; committed: number }>,
  closedIds: [] as string[],
  auditInserts: [] as Array<Record<string, unknown>>,
  revalidateTagMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
}));

vi.mock('next/cache', () => ({
  revalidateTag: mockState.revalidateTagMock,
  revalidatePath: mockState.revalidatePathMock,
}));

vi.mock('@/lib/auth/guards', () => ({
  getFreshSessionWithPermissions: async () => mockState.session,
}));

vi.mock('@/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db')>();

  const db = {
    transaction: async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      let selectIndex = 0;
      const tx = {
        select: () => ({
          from: (table: unknown) => ({
            where: () => {
              if (table === actual.schema.products) {
                return {
                  limit: async () =>
                    mockState.productFound
                      ? [{ id: PRODUCT_ID, slug: 'drumsticks', title: 'Drumsticks' }]
                      : [],
                };
              }
              if (table === actual.schema.productVariants) {
                return Promise.resolve(mockState.mtoVariants);
              }
              if (table === actual.schema.madeToOrderWindows) {
                selectIndex += 1;
                const rows = mockState.openWindows;
                return {
                  limit: async () => (rows.length > 0 ? [rows[0]] : []),
                  then: (resolve: (val: typeof rows) => unknown) => resolve(rows),
                };
              }
              return { limit: async () => [], then: (r: (v: unknown[]) => unknown) => r([]) };
            },
          }),
        }),
        update: () => ({
          set: (values: Record<string, unknown>) => ({
            where: () => ({
              returning: async () => {
                if (values.status === 'CLOSED') {
                  const closed = mockState.openWindows.map((w) => ({ id: w.id }));
                  mockState.closedIds.push(...closed.map((c) => c.id));
                  mockState.openWindows = [];
                  return closed;
                }
                return [];
              },
              then: (resolve: (v: undefined) => unknown) => {
                if (selectIndex > 0 && mockState.openWindows[0]) {
                  mockState.openWindows[0].capacity += 20;
                }
                return resolve(undefined);
              },
            }),
          }),
        }),
        insert: (table: unknown) => ({
          values: async (row: Record<string, unknown>) => {
            if (table === actual.schema.auditLogs) {
              mockState.auditInserts.push(row);
            } else if (table === actual.schema.madeToOrderWindows) {
              mockState.openWindows.push({
                id: 'win-new',
                capacity: Number(row.capacity ?? 0),
                reserved: 0,
                committed: 0,
              });
            }
          },
        }),
      };
      return fn(tx);
    },
  };
  return { ...actual, getDb: () => db };
});

const { POST } = await import('./route');

function makeReq(body: unknown) {
  return new Request(`http://localhost/api/console/products/${PRODUCT_ID}/mto-window`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/console/products/[id]/mto-window', () => {
  beforeEach(() => {
    mockState.session = {
      user: { id: USER_ID, vendorId: null },
      permissions: new Set(['products:write']),
    };
    mockState.productFound = true;
    mockState.mtoVariants = [{ id: VARIANT_ID_1, isActive: true }];
    mockState.openWindows = [{ id: 'win-1', capacity: 25, reserved: 2, committed: 3 }];
    mockState.closedIds = [];
    mockState.auditInserts = [];
    mockState.revalidateTagMock.mockClear();
    mockState.revalidatePathMock.mockClear();
  });

  it('rejects unauthenticated (401) and unauthorized (403) callers before body validation', async () => {
    mockState.session = null;
    const res401 = await POST(makeReq({ invalid: true }), {
      params: Promise.resolve({ id: PRODUCT_ID }),
    });
    expect(res401.status).toBe(401);

    mockState.session = {
      user: { id: USER_ID, vendorId: null },
      permissions: new Set(['orders:read']),
    };
    const res403 = await POST(makeReq({ invalid: true }), {
      params: Promise.resolve({ id: PRODUCT_ID }),
    });
    expect(res403.status).toBe(403);
  });

  it('enforces vendor isolation (404 when product belongs to another vendor)', async () => {
    mockState.session = {
      user: { id: USER_ID, vendorId: VENDOR_ID },
      permissions: new Set(['products:write']),
    };
    mockState.productFound = false;

    const res = await POST(makeReq({ action: 'pause' }), {
      params: Promise.resolve({ id: PRODUCT_ID }),
    });
    expect(res.status).toBe(404);
  });

  it('pauses open harvest windows, logs audit entry, and revalidates catalog caches', async () => {
    const res = await POST(makeReq({ action: 'pause' }), {
      params: Promise.resolve({ id: PRODUCT_ID }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; action: string; total_available: number };
    expect(json).toMatchObject({ ok: true, action: 'pause', total_available: 0 });
    expect(mockState.closedIds).toEqual(['win-1']);
    expect(mockState.auditInserts).toHaveLength(1);
    expect(mockState.auditInserts[0]?.action).toBe('MTO_WINDOW_PAUSED');
    expect(mockState.revalidateTagMock).toHaveBeenCalledWith('catalog', 'max');
  });

  it('reopens a paused harvest window with new capacity and logs MTO_WINDOW_REOPENED', async () => {
    mockState.openWindows = [];
    const res = await POST(makeReq({ action: 'reopen', capacity: 20 }), {
      params: Promise.resolve({ id: PRODUCT_ID }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; action: string; total_available: number };
    expect(json).toMatchObject({ ok: true, action: 'reopen', total_available: 20 });
    expect(mockState.auditInserts).toHaveLength(1);
    expect(mockState.auditInserts[0]?.action).toBe('MTO_WINDOW_REOPENED');
  });
});
