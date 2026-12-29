import { and, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { isDeliverableEmail } from './email-guard';
import {
  ROLE_TEMPLATES,
  STAFF_SESSION_MAX_AGE_MS,
  validatePermissions,
  type Permission,
} from './permissions';

export interface ActiveInvitationSummary {
  id: string;
  email: string;
  templateSlug: string;
  templateLabel: string;
  vendorId: string | null;
  expiresAt: Date;
}

export type AcceptInvitationResult =
  | {
      status: 'ACCEPTED';
      invitationId: string;
      templateSlug: string;
      vendorId: string | null;
      grantedPermissions: Permission[];
    }
  | {
      status:
        | 'USER_NOT_FOUND'
        | 'USER_INACTIVE'
        | 'EMAIL_NOT_VERIFIED'
        | 'GOOGLE_ACCOUNT_REQUIRED'
        | 'NO_ACTIVE_INVITATION'
        | 'INVALID_TEMPLATE'
        | 'SCOPE_CONFLICT';
      reason: string;
    };

/**
 * Returns true ONLY when Better Auth is executing a Google OAuth callback
 * (or Google social sign-in). Ensures Phone OTP and Email OTP session creation
 * can never trigger Staff/Vendor invitation elevation (AGENTS.md Invariant #2).
 */
export function isGoogleOAuthCallbackContext(
  ctx:
    | {
        path?: string | null;
        params?: Record<string, unknown> | null;
        body?: Record<string, unknown> | null;
      }
    | null
    | undefined,
): boolean {
  if (!ctx) return false;
  if (ctx.path === '/callback/:id' && ctx.params?.id === 'google') return true;
  if (ctx.path === '/callback/google') return true;
  if (ctx.path === '/sign-in/social' && ctx.body?.provider === 'google') return true;
  return false;
}

/**
 * Looks up the latest active, unexpired, unclaimed invitation for a verified email.
 * Used to surface an activation prompt for already-signed-in users.
 */
export async function findActiveInvitationForEmail(
  email: string | null | undefined,
  emailIsSynthetic = false,
): Promise<ActiveInvitationSummary | null> {
  if (!isDeliverableEmail(email, emailIsSynthetic)) return null;
  const emailLower = email.trim().toLowerCase();
  const db = getDb();
  const [invite] = await db
    .select({
      id: schema.invitations.id,
      email: schema.invitations.email,
      templateSlug: schema.invitations.templateSlug,
      vendorId: schema.invitations.vendorId,
      expiresAt: schema.invitations.expiresAt,
    })
    .from(schema.invitations)
    .where(
      and(
        sql`LOWER(${schema.invitations.email}) = ${emailLower}`,
        isNull(schema.invitations.acceptedAt),
        gt(schema.invitations.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(schema.invitations.createdAt))
    .limit(1);

  if (!invite) return null;

  return {
    id: invite.id,
    email: invite.email,
    templateSlug: invite.templateSlug,
    templateLabel: ROLE_TEMPLATES[invite.templateSlug]?.label ?? invite.templateSlug,
    vendorId: invite.vendorId,
    expiresAt: invite.expiresAt,
  };
}

/**
 * Checks whether a user currently has a linked Google OAuth row in `public.accounts`.
 */
export async function userHasLinkedGoogleAccount(userId: string): Promise<boolean> {
  const db = getDb();
  const [googleAccount] = await db
    .select({ id: schema.accounts.id })
    .from(schema.accounts)
    .where(
      and(eq(schema.accounts.userId, userId), eq(schema.accounts.providerId, 'google')),
    )
    .limit(1);
  return Boolean(googleAccount);
}

/**
 * Resolves whether a signed-in user has an open, unexpired invitation and whether
 * their current session can accept it directly (verified email + linked Google account
 * + session age <= 8h) or must re-authenticate with Google first.
 */
export async function getPendingInvitationBannerState(
  session: {
    sessionCreatedAt: Date;
    user: {
      id: string;
      email: string | null;
      emailVerified: boolean;
      emailIsSynthetic: boolean;
    };
  },
  nowMs = Date.now(),
): Promise<{ invite: ActiveInvitationSummary; canAcceptDirectly: boolean } | null> {
  const invite = await findActiveInvitationForEmail(
    session.user.email,
    session.user.emailIsSynthetic,
  );
  if (!invite) return null;

  const hasGoogle = await userHasLinkedGoogleAccount(session.user.id);
  const ageMs = nowMs - session.sessionCreatedAt.getTime();
  const isFreshSession = ageMs >= 0 && ageMs <= STAFF_SESSION_MAX_AGE_MS;

  return {
    invite,
    canAcceptDirectly: Boolean(session.user.emailVerified && hasGoogle && isFreshSession),
  };
}

/**
 * Atomically claims the latest active, unexpired Staff/Vendor invitation matching
 * the user's verified Google email, grants its validated `permission_user` rows,
 * attaches `users.vendor_id` (for vendor invites), supersedes any older duplicate
 * open invites for the same email, and appends an immutable `audit_logs` entry.
 *
 * Safe to call concurrently or repeatedly — conditional `WHERE accepted_at IS NULL`
 * guarantees an invitation can never be claimed twice.
 */
export async function acceptPendingInvitationForUser(params: {
  userId: string;
  ipAddress?: string | null;
}): Promise<AcceptInvitationResult> {
  const db = getDb();

  const [[userRow], [googleAccount]] = await Promise.all([
    db
      .select({
        id: schema.users.id,
        email: schema.users.email,
        emailVerified: schema.users.emailVerified,
        emailIsSynthetic: schema.users.emailIsSynthetic,
        vendorId: schema.users.vendorId,
        status: schema.users.status,
      })
      .from(schema.users)
      .where(eq(schema.users.id, params.userId))
      .limit(1),
    db
      .select({ id: schema.accounts.id })
      .from(schema.accounts)
      .where(
        and(eq(schema.accounts.userId, params.userId), eq(schema.accounts.providerId, 'google')),
      )
      .limit(1),
  ]);

  if (!userRow) {
    return { status: 'USER_NOT_FOUND', reason: 'User account not found.' };
  }
  if (userRow.status !== 'ACTIVE') {
    return { status: 'USER_INACTIVE', reason: 'Account is suspended or inactive.' };
  }
  if (!userRow.emailVerified || !isDeliverableEmail(userRow.email, userRow.emailIsSynthetic)) {
    return {
      status: 'EMAIL_NOT_VERIFIED',
      reason: 'Staff and Vendor accounts require a verified Google email sign-in.',
    };
  }
  if (!googleAccount) {
    return {
      status: 'GOOGLE_ACCOUNT_REQUIRED',
      reason: 'Phone OTP or Email OTP accounts cannot accept Staff/Vendor invitations. Sign in with Google.',
    };
  }

  const emailLower = userRow.email.trim().toLowerCase();
  const now = new Date();

  // Fast read before opening a write transaction (uses partial index idx_invitations_email_open)
  const [candidateInvite] = await db
    .select({ id: schema.invitations.id })
    .from(schema.invitations)
    .where(
      and(
        sql`LOWER(${schema.invitations.email}) = ${emailLower}`,
        isNull(schema.invitations.acceptedAt),
        gt(schema.invitations.expiresAt, now),
      ),
    )
    .orderBy(desc(schema.invitations.createdAt))
    .limit(1);

  if (!candidateInvite) {
    return {
      status: 'NO_ACTIVE_INVITATION',
      reason: 'No active or unclaimed invitation found for your Google email.',
    };
  }

  return db.transaction(async (tx) => {
    const txNow = new Date();
    // Re-select the newest open invite inside the tx to avoid claiming a stale duplicate
    const [latestOpen] = await tx
      .select({ id: schema.invitations.id })
      .from(schema.invitations)
      .where(
        and(
          sql`LOWER(${schema.invitations.email}) = ${emailLower}`,
          isNull(schema.invitations.acceptedAt),
          gt(schema.invitations.expiresAt, txNow),
        ),
      )
      .orderBy(desc(schema.invitations.createdAt))
      .limit(1);

    if (!latestOpen) {
      return {
        status: 'NO_ACTIVE_INVITATION' as const,
        reason: 'No active or unclaimed invitation found for your Google email.',
      };
    }

    // Atomic conditional UPDATE ... WHERE accepted_at IS NULL RETURNING *
    const [claimedInvite] = await tx
      .update(schema.invitations)
      .set({ acceptedAt: txNow })
      .where(
        and(
          eq(schema.invitations.id, latestOpen.id),
          isNull(schema.invitations.acceptedAt),
          gt(schema.invitations.expiresAt, txNow),
        ),
      )
      .returning();

    if (!claimedInvite) {
      return {
        status: 'NO_ACTIVE_INVITATION' as const,
        reason: 'No active or unclaimed invitation found for your Google email.',
      };
    }

    const template = ROLE_TEMPLATES[claimedInvite.templateSlug];
    if (!template) {
      throw new Error('INVALID_INVITE_TEMPLATE');
    }

    const isVendorInvite = Boolean(claimedInvite.vendorId) || claimedInvite.templateSlug === 'vendor';
    if (isVendorInvite && !claimedInvite.vendorId) {
      throw new Error('INVALID_VENDOR_INVITE');
    }

    // Prevent mixing platform staff & vendor scopes or silently reassigning another vendor
    const existingPerms = await tx
      .select({ permission: schema.permissionUser.permission })
      .from(schema.permissionUser)
      .where(eq(schema.permissionUser.userId, userRow.id));

    if (!isVendorInvite && userRow.vendorId) {
      // Roll back the claim by throwing inside transaction? No, return cleanly after reverting or throw sentinel.
      throw new ScopeConflictError(
        'This email is already linked to a Vendor account and cannot accept a platform staff invite.',
      );
    }
    if (isVendorInvite && userRow.vendorId && userRow.vendorId !== claimedInvite.vendorId) {
      throw new ScopeConflictError(
        'This email is already linked to a different Vendor account.',
      );
    }
    if (isVendorInvite && !userRow.vendorId && existingPerms.length > 0) {
      throw new ScopeConflictError(
        'This email already has platform staff permissions and cannot be converted to a vendor account.',
      );
    }

    const rawPermissions =
      Array.isArray(claimedInvite.permissionsJson) && claimedInvite.permissionsJson.length > 0
        ? claimedInvite.permissionsJson
        : template.permissions;

    const grantedPermissions = validatePermissions(rawPermissions, {
      vendorScoped: isVendorInvite,
    });

    for (const permission of grantedPermissions) {
      await tx
        .insert(schema.permissionUser)
        .values({
          userId: userRow.id,
          permission,
          assignedBy: claimedInvite.invitedBy,
        })
        .onConflictDoNothing();
    }

    if (claimedInvite.vendorId) {
      await tx
        .update(schema.users)
        .set({ vendorId: claimedInvite.vendorId, updatedAt: txNow })
        .where(eq(schema.users.id, userRow.id));
    }

    // Expire any older superseded open invitations for the same email so they cannot re-fire later
    await tx
      .update(schema.invitations)
      .set({ expiresAt: txNow })
      .where(
        and(
          sql`LOWER(${schema.invitations.email}) = ${emailLower}`,
          ne(schema.invitations.id, claimedInvite.id),
          isNull(schema.invitations.acceptedAt),
          gt(schema.invitations.expiresAt, txNow),
        ),
      );

    await tx.insert(schema.auditLogs).values({
      actorUserId: userRow.id,
      action: 'INVITATION_ACCEPTED',
      entityType: 'USER',
      entityId: userRow.id,
      afterJson: {
        invitation_id: claimedInvite.id,
        template_slug: claimedInvite.templateSlug,
        vendor_id: claimedInvite.vendorId,
        granted_permissions: grantedPermissions,
      },
      ipAddress: params.ipAddress ?? null,
    });

    return {
      status: 'ACCEPTED' as const,
      invitationId: claimedInvite.id,
      templateSlug: claimedInvite.templateSlug,
      vendorId: claimedInvite.vendorId,
      grantedPermissions,
    };
  }).catch((err: unknown) => {
    if (err instanceof ScopeConflictError) {
      return { status: 'SCOPE_CONFLICT' as const, reason: err.message };
    }
    if (
      err instanceof Error &&
      (err.message === 'INVALID_INVITE_TEMPLATE' || err.message === 'INVALID_VENDOR_INVITE')
    ) {
      return { status: 'INVALID_TEMPLATE' as const, reason: 'Invalid invitation role template.' };
    }
    throw err;
  });
}

class ScopeConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScopeConflictError';
  }
}
