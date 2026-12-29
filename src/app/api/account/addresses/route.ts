import { desc, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import {
  isSameAddressFingerprint,
  MAX_SAVED_ADDRESSES,
  normalizeAddressPhone,
  saveAddressSchema,
  serializeSavedAddress,
} from '@/lib/account/addresses';
import { isDeliverableEmail } from '@/lib/auth/email-guard';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * Returns the authenticated customer's profile contact fields, saved delivery
 * addresses (default first), and fallback last-order shipping details (when no
 * saved addresses exist yet) for one-roundtrip checkout auto-population.
 */
export async function GET() {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });
  }

  const db = getDb();
  const [addressRows, lastOrderRows] = await Promise.all([
    db
      .select()
      .from(schema.customerAddresses)
      .where(eq(schema.customerAddresses.userId, session.user.id))
      .orderBy(desc(schema.customerAddresses.isDefault), desc(schema.customerAddresses.updatedAt)),
    db
      .select({
        customerName: schema.orders.customerName,
        customerPhoneE164: schema.orders.customerPhoneE164,
        destinationCountryCode: schema.orders.destinationCountryCode,
        shippingAddressJson: schema.orders.shippingAddressJson,
      })
      .from(schema.orders)
      .where(eq(schema.orders.userId, session.user.id))
      .orderBy(desc(schema.orders.createdAt))
      .limit(1),
  ]);

  const deliverableEmail = isDeliverableEmail(session.user.email, session.user.emailIsSynthetic)
    ? session.user.email
    : null;

  const isPlaceholderName =
    session.user.name.trim().toLowerCase() === 'first rain customer';

  const lastOrder = lastOrderRows[0] ?? null;
  const lastAddrRaw =
    lastOrder?.shippingAddressJson && typeof lastOrder.shippingAddressJson === 'object'
      ? (lastOrder.shippingAddressJson as Record<string, unknown>)
      : null;

  const lastOrderShipping =
    lastOrder && lastAddrRaw && typeof lastAddrRaw.line1 === 'string' && lastAddrRaw.line1.trim()
      ? {
          recipient_name: lastOrder.customerName,
          phone_e164: lastOrder.customerPhoneE164,
          destination_country_code: lastOrder.destinationCountryCode,
          line1: String(lastAddrRaw.line1 ?? '').trim(),
          line2: typeof lastAddrRaw.line2 === 'string' ? lastAddrRaw.line2.trim() || null : null,
          city: typeof lastAddrRaw.city === 'string' ? lastAddrRaw.city.trim() : '',
          state: typeof lastAddrRaw.state === 'string' ? lastAddrRaw.state.trim() : '',
          pincode:
            typeof lastAddrRaw.pincode === 'string'
              ? lastAddrRaw.pincode.trim()
              : typeof lastAddrRaw.postal_code === 'string'
                ? lastAddrRaw.postal_code.trim()
                : '',
        }
      : null;

  return NextResponse.json({
    ok: true,
    profile: {
      name: isPlaceholderName ? '' : session.user.name,
      email: deliverableEmail,
      phone_e164: session.user.phoneE164,
    },
    addresses: addressRows.map(serializeSavedAddress),
    last_order_shipping: lastOrderShipping,
  });
}

/**
 * Creates (or deduplicates when `upsert_matching: true`) a saved delivery address
 * scoped strictly to the authenticated user (`session.user.id`).
 */
export async function POST(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });
  }

  const rl = await checkSlidingLimit({
    prefix: 'account:address:write',
    identifier: session.user.id,
    requests: 20,
    window: '15 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many address updates. Please try again in a few minutes.' },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = saveAddressSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid address details.' },
      { status: 400 },
    );
  }

  let normalizedPhone: string;
  try {
    normalizedPhone = normalizeAddressPhone(parsed.data.phone);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Enter a valid 10-digit Indian mobile number or international number with + country code.',
      },
      { status: 400 },
    );
  }

  const db = getDb();
  const outcome = await db.transaction(async (tx) => {
    // Serialize concurrent address writes per user so MAX_SAVED_ADDRESSES and single-default stay atomic
    await tx.execute(sql`SELECT id FROM public.users WHERE id = ${session.user.id} FOR UPDATE`);

    const existing = await tx
      .select()
      .from(schema.customerAddresses)
      .where(eq(schema.customerAddresses.userId, session.user.id))
      .orderBy(desc(schema.customerAddresses.isDefault), desc(schema.customerAddresses.updatedAt));

    const now = new Date();
    const shouldBeDefault = Boolean(parsed.data.is_default || existing.length === 0);

    // Deduplicate when saving from checkout if the exact same recipient + line1 + pincode exists
    if (parsed.data.upsert_matching) {
      const matched = existing.find((row) =>
        isSameAddressFingerprint(
          {
            recipientName: row.recipientName,
            line1: row.line1,
            pincode: row.pincode,
          },
          {
            recipientName: parsed.data.recipient_name,
            line1: parsed.data.line1,
            pincode: parsed.data.pincode,
          },
        ),
      );
      if (matched) {
        if (shouldBeDefault && !matched.isDefault) {
          await tx
            .update(schema.customerAddresses)
            .set({ isDefault: false, updatedAt: now })
            .where(eq(schema.customerAddresses.userId, session.user.id));
        }
        const preservedLabel =
          parsed.data.label === 'Home' && matched.label !== 'Home'
            ? matched.label
            : parsed.data.label;
        const [updated] = await tx
          .update(schema.customerAddresses)
          .set({
            label: preservedLabel,
            recipientName: parsed.data.recipient_name,
            phoneE164: normalizedPhone,
            line1: parsed.data.line1,
            line2: parsed.data.line2 || null,
            landmark: parsed.data.landmark || null,
            city: parsed.data.city,
            state: parsed.data.state,
            pincode: parsed.data.pincode,
            isDefault: shouldBeDefault || matched.isDefault,
            updatedAt: now,
          })
          .where(eq(schema.customerAddresses.id, matched.id))
          .returning();
        return { address: updated!, status: 200 as const, deduplicated: true };
      }
    }

    if (existing.length >= MAX_SAVED_ADDRESSES) {
      return {
        error: `You can save up to ${MAX_SAVED_ADDRESSES} delivery addresses. Please delete an old address first.`,
        status: 422 as const,
      };
    }

    if (shouldBeDefault && existing.length > 0) {
      await tx
        .update(schema.customerAddresses)
        .set({ isDefault: false, updatedAt: now })
        .where(eq(schema.customerAddresses.userId, session.user.id));
    }

    const [created] = await tx
      .insert(schema.customerAddresses)
      .values({
        userId: session.user.id,
        label: parsed.data.label,
        recipientName: parsed.data.recipient_name,
        phoneE164: normalizedPhone,
        line1: parsed.data.line1,
        line2: parsed.data.line2 || null,
        landmark: parsed.data.landmark || null,
        city: parsed.data.city,
        state: parsed.data.state,
        pincode: parsed.data.pincode,
        isDefault: shouldBeDefault,
        updatedAt: now,
      })
      .returning();

    return { address: created!, status: 201 as const, deduplicated: false };
  });

  if ('error' in outcome) {
    return NextResponse.json({ ok: false, error: outcome.error }, { status: outcome.status });
  }

  return NextResponse.json(
    {
      ok: true,
      address: serializeSavedAddress(outcome.address),
      deduplicated: outcome.deduplicated,
    },
    { status: outcome.status },
  );
}
