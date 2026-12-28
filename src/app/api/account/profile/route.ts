import { and, eq, ne } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isDeliverableEmail, normalizeShippingPhoneE164 } from '@/lib/auth/email-guard';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Please enter your full name (at least 2 characters).')
    .max(150, 'Name must be 150 characters or fewer.'),
  phone: z
    .string()
    .trim()
    .max(24)
    .optional()
    .nullable(),
  marketing_opt_in: z.boolean().optional(),
});

/**
 * Normalizes an optional profile phone number.
 * Uses Indian +91 normalization for 10-digit local numbers, or international E.164 (+<8-15 digits>).
 */
export function normalizeProfilePhone(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const digits = trimmed.replace(/[^\d]/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (trimmed.startsWith('+') && digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  // Fallback to Indian E.164 check (handles 91XXXXXXXXXX)
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  return normalizeShippingPhoneE164(trimmed, 'INTL');
}

export async function GET() {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });
  }

  const db = getDb();
  const [userRow] = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      emailVerified: schema.users.emailVerified,
      emailIsSynthetic: schema.users.emailIsSynthetic,
      phoneE164: schema.users.phoneE164,
      phoneNumberVerified: schema.users.phoneNumberVerified,
      marketingOptIn: schema.users.marketingOptIn,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .where(eq(schema.users.id, session.user.id))
    .limit(1);

  if (!userRow) {
    return NextResponse.json({ ok: false, error: 'Account not found.' }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    profile: {
      id: userRow.id,
      name: userRow.name,
      email: userRow.emailIsSynthetic ? null : userRow.email,
      email_verified: userRow.emailVerified && !userRow.emailIsSynthetic,
      phone_e164: userRow.phoneE164,
      phone_verified: userRow.phoneNumberVerified,
      marketing_opt_in: userRow.marketingOptIn,
      created_at: userRow.createdAt.toISOString(),
      can_close_account: !session.user.vendorId && session.permissions.size === 0,
    },
  });
}

export async function PATCH(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });
  }

  const rl = await checkSlidingLimit({
    prefix: 'account:profile:update',
    identifier: session.user.id,
    requests: 15,
    window: '15 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many profile updates. Please try again in a few minutes.' },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid profile details.' },
      { status: 400 },
    );
  }

  let normalizedPhone: string | null | undefined;
  if (parsed.data.phone !== undefined) {
    try {
      normalizedPhone = normalizeProfilePhone(parsed.data.phone);
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error: 'Enter a valid 10-digit Indian mobile number or international number with country code (e.g. +14155551234).',
        },
        { status: 400 },
      );
    }
  }

  const db = getDb();
  const [current] = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      emailIsSynthetic: schema.users.emailIsSynthetic,
      phoneE164: schema.users.phoneE164,
      phoneNumberVerified: schema.users.phoneNumberVerified,
      marketingOptIn: schema.users.marketingOptIn,
    })
    .from(schema.users)
    .where(eq(schema.users.id, session.user.id))
    .limit(1);

  if (!current) {
    return NextResponse.json({ ok: false, error: 'Account not found.' }, { status: 404 });
  }

  const nextPhone = normalizedPhone === undefined ? current.phoneE164 : normalizedPhone;
  const hasRealEmail = isDeliverableEmail(current.email, current.emailIsSynthetic);

  // Never allow removing the only verified login contact method on phone-only accounts
  if (!nextPhone && !hasRealEmail) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Your mobile number is your primary login method and cannot be removed.',
      },
      { status: 400 },
    );
  }

  // Check phone uniqueness against other accounts if changed
  const phoneChanged = nextPhone !== current.phoneE164;
  if (phoneChanged && nextPhone) {
    const [existingPhoneOwner] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(eq(schema.users.phoneE164, nextPhone), ne(schema.users.id, session.user.id)))
      .limit(1);

    if (existingPhoneOwner) {
      return NextResponse.json(
        { ok: false, error: 'That mobile number is already linked to another account.' },
        { status: 409 },
      );
    }
  }

  const nextMarketingOptIn =
    parsed.data.marketing_opt_in === undefined
      ? current.marketingOptIn
      : parsed.data.marketing_opt_in;

  const [updated] = await db
    .update(schema.users)
    .set({
      name: parsed.data.name,
      phoneE164: nextPhone,
      phoneNumberVerified: phoneChanged ? false : current.phoneNumberVerified,
      marketingOptIn: nextMarketingOptIn,
      updatedAt: new Date(),
    })
    .where(eq(schema.users.id, session.user.id))
    .returning({
      id: schema.users.id,
      name: schema.users.name,
      phoneE164: schema.users.phoneE164,
      phoneNumberVerified: schema.users.phoneNumberVerified,
      marketingOptIn: schema.users.marketingOptIn,
    });

  return NextResponse.json({
    ok: true,
    profile: {
      id: updated?.id ?? current.id,
      name: updated?.name ?? parsed.data.name,
      phone_e164: updated?.phoneE164 ?? nextPhone,
      phone_verified: updated?.phoneNumberVerified ?? false,
      marketing_opt_in: updated?.marketingOptIn ?? nextMarketingOptIn,
    },
  });
}
