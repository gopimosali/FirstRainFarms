import { NextResponse } from 'next/server';
import { getFreshSessionWithPermissions, STAFF_SESSION_MAX_AGE_MS } from '@/lib/auth/guards';
import { acceptPendingInvitationForUser } from '@/lib/auth/invitations';

export const dynamic = 'force-dynamic';

/**
 * Invite-only Staff & Vendor elevation endpoint (AGENTS.md Invariant #2).
 * Strictly verifies:
 * 1. Fresh DB-backed session (<= 8h for privileged elevation).
 * 2. Authoritative DB `email_verified = true` and non-synthetic deliverable email.
 * 3. Linked Google OAuth `accounts` record (`provider_id = 'google'`).
 * 4. Atomic single-use claim via conditional `UPDATE ... WHERE accepted_at IS NULL RETURNING *`.
 */
export async function POST(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ error: 'Please sign in with Google first.' }, { status: 401 });
  }

  if (Date.now() - session.sessionCreatedAt.getTime() > STAFF_SESSION_MAX_AGE_MS) {
    return NextResponse.json(
      {
        error: 'Your session is older than 8 hours. Please sign in with Google again to activate your access.',
        code: 'FRESH_GOOGLE_SIGNIN_REQUIRED',
      },
      { status: 401 },
    );
  }

  const ipAddress =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    null;

  const result = await acceptPendingInvitationForUser({
    userId: session.user.id,
    ipAddress,
  });

  if (result.status === 'ACCEPTED') {
    return NextResponse.json({
      ok: true,
      invitation_id: result.invitationId,
      template_slug: result.templateSlug,
      vendor_id: result.vendorId,
      granted_count: result.grantedPermissions.length,
    });
  }

  if (result.status === 'EMAIL_NOT_VERIFIED' || result.status === 'GOOGLE_ACCOUNT_REQUIRED') {
    return NextResponse.json({ error: result.reason, code: result.status }, { status: 403 });
  }

  if (result.status === 'NO_ACTIVE_INVITATION') {
    return NextResponse.json({ error: result.reason, code: result.status }, { status: 404 });
  }

  if (result.status === 'SCOPE_CONFLICT') {
    return NextResponse.json({ error: result.reason, code: result.status }, { status: 409 });
  }

  return NextResponse.json({ error: result.reason, code: result.status }, { status: 400 });
}
