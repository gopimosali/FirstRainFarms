import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  renderSeasonalHarvestOpenEmail,
  renderSeasonalInterestConfirmationEmail,
} from '@/lib/email/templates';
import {
  csvSafeCell,
  notifySeasonalInterestSchema,
  seasonalInterestSubmitSchema,
} from './validation';

const mockState = vi.hoisted(() => ({
  product: null as null | {
    id: string;
    slug: string;
    title: string;
    villageOrigin: string;
    stateOrigin: string;
    isSeasonal: boolean;
    seasonLabel: string | null;
    seasonStartsOn: string | null;
    seasonEndsOn: string | null;
  },
  variant: null as null | { id: string; label: string },
  insertedRows: [{ id: '11111111-1111-4111-8111-111111111111' }] as Array<{ id: string }>,
  updateCalled: false,
  insertCalled: false,
  sendEmail: vi.fn().mockResolvedValue({ sent: true }),
}));

vi.mock('@/lib/auth/guards', () => ({
  getFreshSessionWithPermissions: async () => null,
}));

vi.mock('@/lib/security/rate-limit', () => ({
  checkSlidingLimit: async () => ({ allowed: true }),
  verifyTurnstileToken: async () => ({ ok: true }),
}));

vi.mock('@/lib/settings/storefront-settings', () => ({
  getPaymentSupportSettings: async () => ({ support_email: 'hello@firstrainfarms.com' }),
}));

vi.mock('@/lib/notifications/mailer', () => ({
  sendGuardedTransactionalEmail: (...args: unknown[]) => mockState.sendEmail(...args),
}));

vi.mock('@/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db')>();
  const db = {
    select: () => ({
      from: (table: unknown) => ({
        where: () => ({
          limit: async () => {
            if (table === actual.schema.products) {
              return mockState.product ? [mockState.product] : [];
            }
            if (table === actual.schema.productVariants) {
              return mockState.variant ? [mockState.variant] : [];
            }
            return [];
          },
        }),
      }),
    }),
    insert: () => ({
      values: () => {
        mockState.insertCalled = true;
        return {
          onConflictDoNothing: () => ({
            returning: async () => mockState.insertedRows,
          }),
        };
      },
    }),
    update: () => ({
      set: () => ({
        where: async () => {
          mockState.updateCalled = true;
        },
      }),
    }),
  };
  return { ...actual, getDb: () => db };
});

const { POST: submitSeasonalInterest } = await import(
  '@/app/api/products/[productId]/interest/route'
);

const PRODUCT_ID = '00000000-0000-4000-8000-000000000010';
const VARIANT_ID = '00000000-0000-4000-8000-000000000020';

describe('Seasonal product interest validation, CSV hygiene & templates', () => {
  it('validates and normalizes full name and email input', () => {
    const ok = seasonalInterestSubmitSchema.parse({
      full_name: '  Lakshmi Narayana  ',
      email: '  Lakshmi.N@Example.COM ',
      variant_id: VARIANT_ID,
      source: 'seasonal_page',
    });
    expect(ok).toEqual({
      full_name: 'Lakshmi Narayana',
      email: 'lakshmi.n@example.com',
      variant_id: VARIANT_ID,
      source: 'seasonal_page',
    });

    expect(
      seasonalInterestSubmitSchema.safeParse({ full_name: 'A', email: 'a@example.com' }).success,
    ).toBe(false);
    expect(
      seasonalInterestSubmitSchema.safeParse({ full_name: 'Lakshmi', email: 'not-an-email' })
        .success,
    ).toBe(false);
  });

  it('validates admin notify payload', () => {
    const parsed = notifySeasonalInterestSchema.parse({
      product_id: PRODUCT_ID,
      custom_note: 'First harvest lot ships this Friday.',
    });
    expect(parsed.mode).toBe('send_email');
    expect(notifySeasonalInterestSchema.safeParse({ product_id: 'bad' }).success).toBe(false);
  });

  it('neutralizes CSV formula injection and escapes commas and quotes', () => {
    expect(csvSafeCell('=CMD()')).toBe("'=CMD()");
    expect(csvSafeCell('+1234')).toBe("'+1234");
    expect(csvSafeCell('-1+1')).toBe("'-1+1");
    expect(csvSafeCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(csvSafeCell('Rama, "Garu"')).toBe('"Rama, ""Garu"""');
  });

  it('renders escaped HTML confirmation and harvest-open emails', () => {
    const confirmHtml = renderSeasonalInterestConfirmationEmail({
      fullName: 'Sita <script>alert(1)</script>',
      productTitle: 'Banganapalle Mangoes',
      villageOrigin: 'Nuzvid',
      stateOrigin: 'Andhra Pradesh',
      seasonLabel: 'Summer Harvest · Apr – Jun',
      windowRangeLabel: 'Apr 15 – Jun 20, 2027',
      variantLabel: '3 kg Orchard Box',
      productUrl: 'https://firstrainfarms.com/products/banganapalle-mangoes',
      supportEmail: 'hello@firstrainfarms.com',
    });
    expect(confirmHtml).toContain('Banganapalle Mangoes');
    expect(confirmHtml).toContain('Nuzvid, Andhra Pradesh');
    expect(confirmHtml).not.toContain('<script>');

    const openHtml = renderSeasonalHarvestOpenEmail({
      fullName: 'Arjun Rao',
      productTitle: 'Banganapalle Mangoes',
      villageOrigin: 'Nuzvid',
      stateOrigin: 'Andhra Pradesh',
      customNote: 'Fresh first-pick lot packed <b>today</b>.',
      productUrl: 'https://firstrainfarms.com/products/banganapalle-mangoes',
    });
    expect(openHtml).toContain('Namaste Arjun, the harvest is open!');
    expect(openHtml).toContain('&lt;b&gt;today&lt;/b&gt;');
  });
});

describe('POST /api/products/[productId]/interest', () => {
  beforeEach(() => {
    mockState.product = {
      id: PRODUCT_ID,
      slug: 'banganapalle-mangoes',
      title: 'Banganapalle Mangoes',
      villageOrigin: 'Nuzvid',
      stateOrigin: 'Andhra Pradesh',
      isSeasonal: true,
      seasonLabel: 'Summer Harvest · Apr – Jun',
      seasonStartsOn: '2027-04-15',
      seasonEndsOn: '2027-06-20',
    };
    mockState.variant = { id: VARIANT_ID, label: '3 kg Orchard Box' };
    mockState.insertedRows = [{ id: '11111111-1111-4111-8111-111111111111' }];
    mockState.updateCalled = false;
    mockState.insertCalled = false;
    mockState.sendEmail.mockClear();
  });

  it('rejects invalid product IDs and invalid payloads', async () => {
    const badId = await submitSeasonalInterest(
      new Request('http://test/api/products/bad/interest', {
        method: 'POST',
        body: JSON.stringify({ full_name: 'Arjun Rao', email: 'arjun@example.com' }),
      }),
      { params: Promise.resolve({ productId: 'bad' }) },
    );
    expect(badId.status).toBe(400);

    const badEmail = await submitSeasonalInterest(
      new Request(`http://test/api/products/${PRODUCT_ID}/interest`, {
        method: 'POST',
        body: JSON.stringify({ full_name: 'Arjun Rao', email: 'bad' }),
      }),
      { params: Promise.resolve({ productId: PRODUCT_ID }) },
    );
    expect(badEmail.status).toBe(400);
  });

  it('silently accepts honeypot submissions without touching the DB', async () => {
    const res = await submitSeasonalInterest(
      new Request(`http://test/api/products/${PRODUCT_ID}/interest`, {
        method: 'POST',
        body: JSON.stringify({
          full_name: 'Bot User',
          email: 'bot@example.com',
          website: 'https://spam.example',
        }),
      }),
      { params: Promise.resolve({ productId: PRODUCT_ID }) },
    );
    expect(res.status).toBe(200);
    expect(mockState.insertCalled).toBe(false);
    expect(mockState.sendEmail).not.toHaveBeenCalled();
  });

  it('rejects non-seasonal and missing products', async () => {
    mockState.product = null;
    const notFound = await submitSeasonalInterest(
      new Request(`http://test/api/products/${PRODUCT_ID}/interest`, {
        method: 'POST',
        body: JSON.stringify({ full_name: 'Arjun Rao', email: 'arjun@example.com' }),
      }),
      { params: Promise.resolve({ productId: PRODUCT_ID }) },
    );
    expect(notFound.status).toBe(404);

    mockState.product = {
      id: PRODUCT_ID,
      slug: 'bilona-ghee',
      title: 'Bilona Cow Ghee',
      villageOrigin: 'Guntur',
      stateOrigin: 'Andhra Pradesh',
      isSeasonal: false,
      seasonLabel: null,
      seasonStartsOn: null,
      seasonEndsOn: null,
    };
    const yearRound = await submitSeasonalInterest(
      new Request(`http://test/api/products/${PRODUCT_ID}/interest`, {
        method: 'POST',
        body: JSON.stringify({ full_name: 'Arjun Rao', email: 'arjun@example.com' }),
      }),
      { params: Promise.resolve({ productId: PRODUCT_ID }) },
    );
    expect(yearRound.status).toBe(400);
  });

  it('records a new signup and sends confirmation email once', async () => {
    const res = await submitSeasonalInterest(
      new Request(`http://test/api/products/${PRODUCT_ID}/interest`, {
        method: 'POST',
        body: JSON.stringify({
          full_name: 'Arjun Rao',
          email: 'Arjun@Example.com',
          variant_id: VARIANT_ID,
          source: 'pdp',
        }),
      }),
      { params: Promise.resolve({ productId: PRODUCT_ID }) },
    );
    const json = (await res.json()) as { ok: boolean; already_registered: boolean };
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.already_registered).toBe(false);
    expect(mockState.insertCalled).toBe(true);
    expect(mockState.updateCalled).toBe(false);
    expect(mockState.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('refreshes existing pending signup without sending a duplicate email', async () => {
    mockState.insertedRows = [];
    const res = await submitSeasonalInterest(
      new Request(`http://test/api/products/${PRODUCT_ID}/interest`, {
        method: 'POST',
        body: JSON.stringify({
          full_name: 'Arjun K. Rao',
          email: 'arjun@example.com',
          source: 'seasonal_page',
        }),
      }),
      { params: Promise.resolve({ productId: PRODUCT_ID }) },
    );
    const json = (await res.json()) as { ok: boolean; already_registered: boolean };
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.already_registered).toBe(true);
    expect(mockState.updateCalled).toBe(true);
    expect(mockState.sendEmail).not.toHaveBeenCalled();
  });
});
