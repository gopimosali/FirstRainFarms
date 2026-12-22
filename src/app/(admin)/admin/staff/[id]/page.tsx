import { eq, sql } from 'drizzle-orm';
import { CheckCircle2 } from 'lucide-react';
import { notFound } from 'next/navigation';
import {
  revokeUserSessionsAction,
  updateStaffPermissionsAction,
} from '@/app/(admin)/admin/staff-actions';
import {
  ConsolePageHeader,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { RolePermissionPicker } from '@/components/console/RolePermissionPicker';
import { StepUpVerifyBanner } from '@/components/console/StepUpVerifyBanner';
import { requirePermission } from '@/lib/auth/guards';
import { type Permission } from '@/lib/auth/permissions';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminStaffDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requirePermission('users:manage');
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [[user], userPerms, [sessionCount]] = await Promise.all([
    db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1),
    db
      .select({ permission: schema.permissionUser.permission })
      .from(schema.permissionUser)
      .where(eq(schema.permissionUser.userId, id)),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(schema.sessions)
      .where(eq(schema.sessions.userId, id)),
  ]);

  if (!user) notFound();

  const activePermissions = userPerms.map((p) => p.permission as Permission);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={user.name}
        description={`${user.email ?? 'No email'} · Signed-in devices: ${sessionCount?.cnt ?? 0}`}
        backHref="/admin/staff"
        backLabel="Back to Team & Access"
        actions={
          <>
            <StatusBadge status={user.status} />
            <form action={revokeUserSessionsAction}>
              <input type="hidden" name="user_id" value={user.id} />
              <button
                type="submit"
                className="h-9 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100"
              >
                Sign Out All Devices
              </button>
            </form>
          </>
        }
      />

      {sp.saved === '1' && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          Access permissions updated immediately.
        </div>
      )}
      {sp.error === 'STEP_UP_AUTH_REQUIRED' ? (
        <StepUpVerifyBanner returnPath={`/admin/staff/${user.id}`} />
      ) : sp.error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900">
          {sp.error}
        </div>
      ) : null}

      <form
        action={updateStaffPermissionsAction}
        className="space-y-5 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs sm:p-6"
      >
        <input type="hidden" name="user_id" value={user.id} />

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/80 pb-4">
          <div>
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Allowed Actions for This Member
            </h2>
            <p className="text-stone-600">
              Pick a role preset to auto-fill permissions, or toggle any checkbox individually.
              Changes apply right away.
            </p>
          </div>
          <label className="flex items-center gap-2 font-semibold text-frf-forest">
            Account Status:
            <select
              name="status"
              defaultValue={user.status}
              className="h-9 rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended (Signs out everywhere)</option>
            </select>
          </label>
        </div>

        <RolePermissionPicker
          mode="edit"
          initialPermissions={activePermissions}
          lockedVendorAccount={Boolean(user.vendorId)}
        />

        <div className="flex justify-end border-t border-stone-200/80 pt-4">
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Save Access Changes
          </button>
        </div>
      </form>
    </div>
  );
}
