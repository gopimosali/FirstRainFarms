import { and, eq, notInArray } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { isProdRuntime } from '@/lib/env';
import { checkSlidingLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const closeAccountSchema = z.object({
  confirm: z
    .string()
    .trim()
    .refine((v) => v.toUpperCase() === 'CLOSE', 'Please type CLOSE to confirm closing your account.'),
  reason: z.string().trim().max(300).optional(),
});

const SESSION_COOKIE_NAMES = [
  'better-auth.session_token',
  '__Secure-better-auth.session_token',
  'better-auth.session_data',
  '__Secure-better-auth.session_data',
] as const;

function appendSessionCookieClearHeaders(request: Request, response: NextResponse) {
  const secure = isProdRuntime();
  const rawHost =
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    new URL(request.url).hostname;
  const hostHeader = rawHost.split(',')[0]?.split(':')[0]?.trim().toLowerCase() ?? '';
  const isProdDomain = hostHeader === 'firstrainfarms.com' || hostHeader.endsWith('.firstrainfarms.com');

  for (const name of SESSION_COOKIE_NAMES) {
    response.headers.append(
      'set-cookie',
      `${name}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; HttpOnly; ${secure ? 'Secure; ' : ''}SameSite=Lax`,
    );
    if (isProdDomain) {
      response.headers.append(
        'set-cookie',
        `${name}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Domain=firstrainfarms.com; Path=/; HttpOnly; Secure; SameSite=Lax`,
      );
    }
  }
}

/**
 * Self-service customer account closure (soft-delete per AGENTS.md Invariant #10):
 * 1. Enforces active authenticated session BEFORE validation.
 * 2. Blocks Staff/Admin and Vendor accounts (must be deactivated by a Super Admin).
 * 3. Blocks closure if any PAID order is still in flight (not DELIVERED / CANCELLED).
 * 4. Inside a PG transaction: sets `users.status = 'SUSPENDED'`, disables marketing,
 *    deletes all active `sessions`, and appends an immutable `audit_logs` entry.
 * 5. Clears browser session cookies immediately.
 */
export async function POST(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });
  }

  // Privileged staff & vendor accounts cannot self-close to prevent orphaned payouts/ops
  if (session.user.vendorId || session.permissions.size > 0) {
    return NextResponse.json(
      {
        ok: false,
        code: 'PRIVILEGED_ACCOUNT_CLOSE_BLOCKED',
        error:
          'Staff and village producer accounts cannot be self-closed. Please ask a First Rain Farms administrator to deactivate your workspace access.',
      },
      { status: 403 },
    );
  }

  const rl = await checkSlidingLimit({
    prefix: 'account:close',
    identifier: session.user.id,
    requests: 5,
    window: '15 m',
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many requests. Please wait a few minutes and try again.' },
      { status: rl.unavailable ? 503 : 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = closeAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Confirmation is required.' },
      { status: 400 },
    );
  }

  const db = getDb();

  // Protect in-flight paid orders from being orphaned before delivery
  const [openPaidOrder] = await db
    .select({ id: schema.orders.id, orderNumber: schema.orders.orderNumber })
    .from(schema.orders)
    .where(
      and(
        eq(schema.orders.userId, session.user.id),
        eq(schema.orders.paymentStatus, 'PAID'),
        notInArray(schema.orders.fulfillmentStatus, ['DELIVERED', 'CANCELLED']),
      ),
    )
    .limit(1);

  if (openPaidOrder) {
    return NextResponse.json(
      {
        ok: false,
        code: 'OPEN_ORDERS_EXIST',
        error: `Order ${openPaidOrder.orderNumber} is currently in progress. Please wait until your active order is delivered before closing your account, or contact customer care.`,
      },
      { status: 409 },
    );
  }

  const ipAddress =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim().slice(0, 64) ??
    request.headers.get('x-real-ip')?.slice(0, 64) ??
    null;

  await db.transaction(async (tx) => {
    await tx
      .update(schema.users)
      .set({
        status: 'SUSPENDED',
        marketingOptIn: false,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, session.user.id));

    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, session.user.id));

    await tx.insert(schema.auditLogs).values({
      actorUserId: session.user.id,
      action: 'ACCOUNT_CLOSED',
      entityType: 'USER',
      entityId: session.user.id,
      beforeJson: {
        status: session.user.status,
        name: session.user.name,
      },
      afterJson: {
        status: 'SUSPENDED',
        marketing_opt_in: false,
        reason: parsed.data.reason || null,
      },
      ipAddress,
    });
  });

  const response = NextResponse.json({ ok: true });
  appendSessionCookieClearHeaders(request, response);
  return response;
}
