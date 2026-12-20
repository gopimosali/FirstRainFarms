import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { ROLE_TEMPLATES } from '@/lib/auth/permissions';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Invite-only Staff & Vendor elevation endpoint (AGENTS.md Invariant #2).
 * Strictly requires verified Google OAuth email (NEVER allows Phone OTP elevation).
 */
export async function POST(request: Request) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ error: 'Please sign in with Google first.' }, { status: 401 });
  }

  if (session.user.emailIsSynthetic || !session.user.email) {
    return NextResponse.json(
      { error: 'Staff and Vendor accounts require a verified Google email sign-in.' },
      { status: 403 },
    );
  }

  const db = getDb();
  const emailLower = session.user.email.toLowerCase();
  const ipAddress =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    null;

  const result = await db.transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(schema.invitations)
      .where(
        and(
          sql`LOWER(${schema.invitations.email}) = ${emailLower}`,
          isNull(schema.invitations.acceptedAt),
          gt(schema.invitations.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!invite) return null;

    const template = ROLE_TEMPLATES[invite.templateSlug];
    if (!template) throw new Error('INVALID_INVITE_TEMPLATE');

    for (const permission of template.permissions) {
      await tx
        .insert(schema.permissionUser)
        .values({
          userId: session.user.id,
          permission,
          assignedBy: invite.invitedBy,
        })
        .onConflictDoNothing();
    }

    if (invite.vendorId) {
      await tx
        .update(schema.users)
        .set({ vendorId: invite.vendorId })
        .where(eq(schema.users.id, session.user.id));
    }

    await tx
      .update(schema.invitations)
      .set({ acceptedAt: new Date() })
      .where(eq(schema.invitations.id, invite.id));

    await tx.insert(schema.auditLogs).values({
      actorUserId: session.user.id,
      action: 'INVITATION_ACCEPTED',
      entityType: 'USER',
      entityId: session.user.id,
      afterJson: {
        invitation_id: invite.id,
        template_slug: invite.templateSlug,
        vendor_id: invite.vendorId,
        granted_permissions: template.permissions,
      },
      ipAddress,
    });

    return { template_slug: invite.templateSlug, granted_count: template.permissions.length };
  });

  if (!result) {
    return NextResponse.json({ error: 'No active invitation found for your email.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, ...result });
}
