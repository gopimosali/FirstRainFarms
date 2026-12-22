'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { ALL_PERMISSIONS, validatePermissions } from '@/lib/auth/permissions';
import { schema } from '@/lib/db';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';

const updateStaffPermsSchema = z.object({
  user_id: z.string().uuid(),
  permissions: z
    .array(z.string().refine((p) => ALL_PERMISSIONS.has(p), 'Invalid permission'))
    .min(1, 'Select at least 1 permission'),
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});

/**
 * Updates granular runtime permissions in `permission_user` + user status.
 * Protected by `users:manage` (with step-up auth), self-lockout guard,
 * vendor-scope safety check, and immutable audit logging.
 */
export async function updateStaffPermissionsAction(formData: FormData) {
  const userId = String(formData.get('user_id') ?? '');
  const permissions = formData.getAll('permissions').map(String);

  const result = await executeGuardedMutation({
    permission: 'users:manage',
    schema: updateStaffPermsSchema,
    rawInput: {
      user_id: userId,
      permissions,
      status: formData.get('status') || 'ACTIVE',
    },
    handler: async ({ tx, input, session }) => {
      const [targetUser] = await tx
        .select({ id: schema.users.id, vendorId: schema.users.vendorId })
        .from(schema.users)
        .where(eq(schema.users.id, input.user_id))
        .limit(1);
      if (!targetUser) throw new Error('User not found.');

      const uniquePerms = validatePermissions(input.permissions, {
        vendorScoped: Boolean(targetUser.vendorId),
      });

      // Prevent admin from locking themselves out of Team & Access control
      if (input.user_id === session.user.id && !uniquePerms.includes('users:manage')) {
        throw new Error('You cannot remove Manage Team & Access from your own account.');
      }

      const existingPerms = await tx
        .select({ permission: schema.permissionUser.permission })
        .from(schema.permissionUser)
        .where(eq(schema.permissionUser.userId, input.user_id));

      await tx.delete(schema.permissionUser).where(eq(schema.permissionUser.userId, input.user_id));

      for (const perm of uniquePerms) {
        await tx.insert(schema.permissionUser).values({
          userId: input.user_id,
          permission: perm,
          assignedBy: session.user.id,
        });
      }

      await tx
        .update(schema.users)
        .set({ status: input.status })
        .where(eq(schema.users.id, input.user_id));

      // If suspended, immediately cut all live Better Auth DB sessions
      if (input.status === 'SUSPENDED') {
        await tx.delete(schema.sessions).where(eq(schema.sessions.userId, input.user_id));
      }

      return {
        data: { userId: input.user_id, count: uniquePerms.length },
        audit: {
          action: 'STAFF_PERMISSIONS_UPDATED',
          entityType: 'USER',
          entityId: input.user_id,
          before: { permissions: existingPerms.map((p) => p.permission) },
          after: { permissions: uniquePerms, status: input.status },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/admin/staff');
    revalidatePath(`/admin/staff/${userId}`);
    redirect(`/admin/staff/${userId}?saved=1`);
  }
  redirect(`/admin/staff/${userId}?error=${encodeURIComponent(result.error)}`);
}

const revokeSessionsSchema = z.object({
  user_id: z.string().uuid(),
});

export async function revokeUserSessionsAction(formData: FormData) {
  const userId = String(formData.get('user_id') ?? '');
  const result = await executeGuardedMutation({
    permission: 'users:manage',
    schema: revokeSessionsSchema,
    rawInput: { user_id: userId },
    handler: async ({ tx, input }) => {
      await tx.delete(schema.sessions).where(eq(schema.sessions.userId, input.user_id));
      return {
        data: { userId: input.user_id },
        audit: {
          action: 'USER_SESSIONS_REVOKED',
          entityType: 'USER',
          entityId: input.user_id,
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath(`/admin/staff/${userId}`);
  }
}
