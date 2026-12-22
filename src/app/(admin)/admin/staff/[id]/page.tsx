import { eq, sql } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import {
  revokeUserSessionsAction,
  updateStaffPermissionsAction,
} from '@/app/(admin)/admin/staff-actions';
import {
  ConsolePageHeader,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { PERMISSION_GROUPS } from '@/lib/auth/permissions';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminStaffDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission('users:manage');
  const { id } = await params;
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

  const activeSet = new Set(userPerms.map((p) => p.permission));

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={user.name}
        description={`${user.email ?? 'No email'} · Active DB sessions: ${sessionCount?.cnt ?? 0}`}
        backHref="/admin/staff"
        backLabel="Back to Staff & Permissions"
        actions={
          <>
            <StatusBadge status={user.status} />
            <form action={revokeUserSessionsAction}>
              <input type="hidden" name="user_id" value={user.id} />
              <button
                type="submit"
                className="h-9 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100"
              >
                Force Revoke All Sessions
              </button>
            </form>
          </>
        }
      />

      <form
        action={updateStaffPermissionsAction}
        className="space-y-5 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs"
      >
        <input type="hidden" name="user_id" value={user.id} />

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-frf-forest/10 pb-4">
          <div>
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Granular Permission Matrix (`permission_user`)
            </h2>
            <p className="text-frf-forest/65">
              Changes take effect immediately on the user&apos;s next request via live DB verification.
            </p>
          </div>
          <label className="flex items-center gap-2 font-semibold text-frf-forest">
            Account Status:
            <select
              name="status"
              defaultValue={user.status}
              className="h-9 rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="SUSPENDED">SUSPENDED (Revokes Sessions)</option>
            </select>
          </label>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {PERMISSION_GROUPS.map((grp) => (
            <div
              key={grp.group}
              className="rounded-xl border border-frf-forest/10 bg-frf-cream/35 p-4"
            >
              <h3 className="font-heading text-xs font-bold uppercase tracking-wider text-frf-terracotta">
                {grp.group}
              </h3>
              <div className="mt-3 space-y-2.5">
                {grp.items.map((item) => (
                  <label key={item.key} className="flex cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      name="permissions"
                      value={item.key}
                      defaultChecked={activeSet.has(item.key)}
                      className="mt-0.5 h-4 w-4 accent-frf-forest"
                    />
                    <span>
                      <span className="block font-semibold text-frf-forest">
                        {item.label}{' '}
                        <code className="rounded bg-white px-1 text-[10px] font-normal text-frf-forest/65">
                          {item.key}
                        </code>
                      </span>
                      <span className="block text-[11px] text-frf-forest/65">
                        {item.description}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-frf-forest/10 pt-4">
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Save Granular Permissions
          </button>
        </div>
      </form>
    </div>
  );
}
