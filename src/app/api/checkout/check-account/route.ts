import { NextResponse } from 'next/server';
import { z } from 'zod';
import { findExistingAccountByContact } from '@/lib/account/existing-account';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const checkAccountSchema = z.object({
  phone: z.string().trim().max(25).optional().nullable(),
  email: z.string().trim().max(255).optional().nullable(),
  destination_country_code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .default('IN'),
});

/**
 * Rate-limited guest checkout pre-check: detects if the entered mobile or email
 * already belongs to an existing First Rain Farms account so the UI can prompt
 * the customer to sign in first (preserving their cart via guest->user merge).
 */
export async function POST(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (session?.user?.id) {
    return NextResponse.json({ ok: true, requires_login: false });
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown';

  const rl = await checkSlidingLimit({
    prefix: 'checkout:check-account',
    identifier: ip,
    requests: 15,
    window: '10 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: rl.unavailable
          ? 'Service temporarily unavailable.'
          : 'Too many requests. Please wait a moment.',
      },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = checkAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: true, requires_login: false });
  }

  const existing = await findExistingAccountByContact({
    phone: parsed.data.phone,
    email: parsed.data.email,
    destinationCountryCode: parsed.data.destination_country_code,
  });

  return NextResponse.json({
    ok: true,
    requires_login: existing.exists,
    login_url: existing.exists ? '/login?next=/checkout' : null,
  });
}
