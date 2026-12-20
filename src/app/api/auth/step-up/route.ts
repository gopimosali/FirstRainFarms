import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { isDeliverableEmail } from '@/lib/auth/email-guard';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

const RECENT_REAUTH_WINDOW_MS = 5 * 60 * 1000; // 5 minutes from fresh Google OAuth sign-in

/**
 * Stamps `sessions.step_up_verified_at` for high-risk finance & RBAC actions
 * ONLY after confirming:
 * 1. Verified non-synthetic Google OAuth identity in `accounts`.
 * 2. Fresh sign-in event (session created within the last 5 minutes).
 * Otherwise returns 403 REAUTH_REQUIRED instructing the UI to trigger fresh Google re-auth.
 */
export async function POST(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  if (
    !session.user.emailVerified ||
    !isDeliverableEmail(session.user.email, session.user.emailIsSynthetic)
  ) {
    return NextResponse.json(
      { error: 'Verified Google email is required for step-up authentication.' },
      { status: 403 },
    );
  }

  if (Date.now() - session.sessionCreatedAt.getTime() > RECENT_REAUTH_WINDOW_MS) {
    return NextResponse.json(
      {
        error: 'Please re-authenticate with Google to complete step-up verification.',
        code: 'REAUTH_REQUIRED',
        reauth_url: '/api/auth/sign-in/social?provider=google&callbackURL=/admin/orders',
      },
      { status: 403 },
    );
  }

  const db = getDb();
  const [googleAccount] = await db
    .select({ id: schema.accounts.id })
    .from(schema.accounts)
    .where(
      and(
        eq(schema.accounts.userId, session.user.id),
        eq(schema.accounts.providerId, 'google'),
      ),
    )
    .limit(1);

  if (!googleAccount) {
    return NextResponse.json(
      { error: 'Google OAuth provider account is required for step-up verification.' },
      { status: 403 },
    );
  }

  const now = new Date();
  const ipAddress =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    null;

  await db.transaction(async (tx) => {
    await tx
      .update(schema.sessions)
      .set({ stepUpVerifiedAt: now })
      .where(eq(schema.sessions.id, session.sessionId));

    await tx.insert(schema.auditLogs).values({
      actorUserId: session.user.id,
      action: 'STEP_UP_VERIFIED',
      entityType: 'SESSION',
      entityId: session.sessionId,
      afterJson: { verified_at: now.toISOString(), provider: 'google' },
      ipAddress,
    });
  });

  return NextResponse.json({ ok: true, step_up_verified_at: now.toISOString() });
}
