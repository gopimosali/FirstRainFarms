import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import {
  normalizeAddressPhone,
  serializeSavedAddress,
  updateAddressSchema,
} from '@/lib/account/addresses';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f-]{36}$/i;

/**
 * Updates a saved delivery address (or promotes it to default) strictly for `session.user.id`.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: 'Invalid address ID.' }, { status: 400 });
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
  const parsed = updateAddressSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid address details.' },
      { status: 400 },
    );
  }

  let normalizedPhone: string | undefined;
  if (parsed.data.phone !== undefined) {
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
  }

  const db = getDb();
  const updated = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM public.users WHERE id = ${session.user.id} FOR UPDATE`);

    const [existing] = await tx
      .select()
      .from(schema.customerAddresses)
      .where(
        and(
          eq(schema.customerAddresses.id, id),
          eq(schema.customerAddresses.userId, session.user.id),
        ),
      )
      .limit(1);

    if (!existing) return null;

    const now = new Date();
    let nextIsDefault = parsed.data.is_default;
    if (parsed.data.is_default === true) {
      await tx
        .update(schema.customerAddresses)
        .set({ isDefault: false, updatedAt: now })
        .where(eq(schema.customerAddresses.userId, session.user.id));
    } else if (parsed.data.is_default === false && existing.isDefault) {
      // Never leave a user with saved addresses having zero defaults
      const [fallbackDefault] = await tx
        .select({ id: schema.customerAddresses.id })
        .from(schema.customerAddresses)
        .where(
          and(
            eq(schema.customerAddresses.userId, session.user.id),
            ne(schema.customerAddresses.id, id),
          ),
        )
        .orderBy(desc(schema.customerAddresses.updatedAt))
        .limit(1);

      if (fallbackDefault) {
        await tx
          .update(schema.customerAddresses)
          .set({ isDefault: true, updatedAt: now })
          .where(eq(schema.customerAddresses.id, fallbackDefault.id));
      } else {
        // Sole remaining address stays default
        nextIsDefault = true;
      }
    }

    const [row] = await tx
      .update(schema.customerAddresses)
      .set({
        ...(parsed.data.label !== undefined ? { label: parsed.data.label } : {}),
        ...(parsed.data.recipient_name !== undefined
          ? { recipientName: parsed.data.recipient_name }
          : {}),
        ...(normalizedPhone !== undefined ? { phoneE164: normalizedPhone } : {}),
        ...(parsed.data.line1 !== undefined ? { line1: parsed.data.line1 } : {}),
        ...(parsed.data.line2 !== undefined ? { line2: parsed.data.line2 || null } : {}),
        ...(parsed.data.landmark !== undefined ? { landmark: parsed.data.landmark || null } : {}),
        ...(parsed.data.city !== undefined ? { city: parsed.data.city } : {}),
        ...(parsed.data.state !== undefined ? { state: parsed.data.state } : {}),
        ...(parsed.data.pincode !== undefined ? { pincode: parsed.data.pincode } : {}),
        ...(nextIsDefault !== undefined ? { isDefault: nextIsDefault } : {}),
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.customerAddresses.id, id),
          eq(schema.customerAddresses.userId, session.user.id),
        ),
      )
      .returning();

    return row ?? null;
  });

  if (!updated) {
    return NextResponse.json({ ok: false, error: 'Address not found.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, address: serializeSavedAddress(updated) });
}

/**
 * Deletes a saved delivery address strictly for `session.user.id`.
 * If the deleted address was the default, promotes the most recently updated remaining address.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: 'Invalid address ID.' }, { status: 400 });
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

  const db = getDb();
  const deleted = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM public.users WHERE id = ${session.user.id} FOR UPDATE`);

    const [removed] = await tx
      .delete(schema.customerAddresses)
      .where(
        and(
          eq(schema.customerAddresses.id, id),
          eq(schema.customerAddresses.userId, session.user.id),
        ),
      )
      .returning({ id: schema.customerAddresses.id, isDefault: schema.customerAddresses.isDefault });

    if (!removed) return null;

    if (removed.isDefault) {
      const [nextDefault] = await tx
        .select({ id: schema.customerAddresses.id })
        .from(schema.customerAddresses)
        .where(eq(schema.customerAddresses.userId, session.user.id))
        .orderBy(desc(schema.customerAddresses.updatedAt))
        .limit(1);

      if (nextDefault) {
        await tx
          .update(schema.customerAddresses)
          .set({ isDefault: true, updatedAt: new Date() })
          .where(eq(schema.customerAddresses.id, nextDefault.id));
      }
    }

    return removed;
  });

  if (!deleted) {
    return NextResponse.json({ ok: false, error: 'Address not found.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id: deleted.id });
}
