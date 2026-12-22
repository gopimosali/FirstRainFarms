import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { isDeliverableEmail } from '@/lib/auth/email-guard';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { ROLE_TEMPLATES, validatePermissions } from '@/lib/auth/permissions';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Invite-only Staff & Vendor elevation endpoint (AGENTS.md Invariant #2).
 * Strictly verifies:
 * 1. Authoritative DB `email_verified = true` and non-synthetic deliverable email.
 * 2. Linked Google OAuth `accounts` record (`provider_id = 'google'`).
 * 3. Atomic single-use claim via conditional `UPDATE ... WHERE accepted_at IS NULL RETURNING *`.
 */
export async function POST(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ error: 'Please sign in with Google first.' }, { status: 401 });
  }

  if (
    !session.user.emailVerified ||
    !isDeliverableEmail(session.user.email, session.user.emailIsSynthetic)
  ) {
    return NextResponse.json(
      { error: 'Staff and Vendor accounts require a verified Google email sign-in.' },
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
      { error: 'Phone OTP accounts cannot accept Staff/Vendor invitations. Sign in with Google.' },
      { status: 403 },
    );
  }

  const emailLower = session.user.email.toLowerCase();
  const ipAddress =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    null;

  const result = await db.transaction(async (tx) => {
    // Atomic conditional UPDATE ... RETURNING guarantees an invitation can NEVER be claimed twice concurrently
    const [claimedInvite] = await tx
      .update(schema.invitations)
      .set({ acceptedAt: new Date() })
      .where(
        and(
          sql`LOWER(${schema.invitations.email}) = ${emailLower}`,
          isNull(schema.invitations.acceptedAt),
          gt(schema.invitations.expiresAt, new Date()),
        ),
      )
      .returning();

    if (!claimedInvite) return null;

    const template = ROLE_TEMPLATES[claimedInvite.templateSlug];
    if (!template) throw new Error('INVALID_INVITE_TEMPLATE');

    const rawPermissions =
      Array.isArray(claimedInvite.permissionsJson) && claimedInvite.permissionsJson.length > 0
        ? claimedInvite.permissionsJson
        : template.permissions;

    const grantedPermissions = validatePermissions(rawPermissions, {
      vendorScoped: Boolean(claimedInvite.vendorId) || claimedInvite.templateSlug === 'vendor',
    });

    for (const permission of grantedPermissions) {
      await tx
        .insert(schema.permissionUser)
        .values({
          userId: session.user.id,
          permission,
          assignedBy: claimedInvite.invitedBy,
        })
        .onConflictDoNothing();
    }

    if (claimedInvite.vendorId) {
      await tx
        .update(schema.users)
        .set({ vendorId: claimedInvite.vendorId })
        .where(eq(schema.users.id, session.user.id));
    }

    await tx.insert(schema.auditLogs).values({
      actorUserId: session.user.id,
      action: 'INVITATION_ACCEPTED',
      entityType: 'USER',
      entityId: session.user.id,
      afterJson: {
        invitation_id: claimedInvite.id,
        template_slug: claimedInvite.templateSlug,
        vendor_id: claimedInvite.vendorId,
        granted_permissions: grantedPermissions,
      },
      ipAddress,
    });

    return {
      template_slug: claimedInvite.templateSlug,
      granted_count: grantedPermissions.length,
    };
  });

  if (!result) {
    return NextResponse.json(
      { error: 'No active or unclaimed invitation found for your Google email.' },
      { status: 404 },
    );
  }

  return NextResponse.json({ ok: true, ...result });
}
