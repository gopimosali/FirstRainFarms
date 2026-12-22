import { desc, eq, sql } from 'drizzle-orm';
import { ArrowRight, UserPlus } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminStaffPage() {
  await requirePermission('users:manage');
  const db = getDb();

  const [staffMembers, invites] = await Promise.all([
    db
      .select({
        id: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        status: schema.users.status,
        vendorId: schema.users.vendorId,
        permCount: sql<number>`count(${schema.permissionUser.permission})::int`,
      })
      .from(schema.users)
      .innerJoin(schema.permissionUser, eq(schema.users.id, schema.permissionUser.userId))
      .groupBy(schema.users.id)
      .orderBy(desc(sql`count(${schema.permissionUser.permission})`)),
    db.select().from(schema.invitations).orderBy(desc(schema.invitations.createdAt)).limit(30),
  ]);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Staff, Vendors & Granular Permissions"
        description="Manage privileged internal staff & vendor accounts via verified Google OAuth invites and granular permission_user keys."
        actions={
          <Link
            href="/admin/staff/invite"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <UserPlus className="h-4 w-4" />
            Invite Staff / Vendor
          </Link>
        }
      />

      {/* Active Privileged Accounts */}
      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            Active Privileged Accounts ({staffMembers.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Google Email</th>
                <th className="px-4 py-2.5">Scope</th>
                <th className="px-4 py-2.5 text-right">Permissions</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {staffMembers.map((u) => (
                <tr key={u.id} className="hover:bg-frf-cream/30">
                  <td className="px-4 py-3 font-semibold text-frf-forest">{u.name}</td>
                  <td className="px-4 py-3 font-mono text-[11px]">{u.email ?? '—'}</td>
                  <td className="px-4 py-3">
                    {u.vendorId ? (
                      <span className="rounded bg-frf-cream px-2 py-0.5 text-[10px] font-bold text-frf-terracotta">
                        Vendor Scoped
                      </span>
                    ) : (
                      <span className="rounded bg-frf-forest/10 px-2 py-0.5 text-[10px] font-bold text-frf-forest">
                        Internal Staff / Admin
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold">{u.permCount} / 15</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={u.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/admin/staff/${u.id}`}
                      className="inline-flex items-center gap-1 rounded-md bg-frf-forest px-2.5 py-1 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                    >
                      Permissions
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Invitations */}
      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="flex items-center justify-between border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            Recent Invitations ({invites.length})
          </h2>
          <Link href="/admin/staff/invite" className="text-xs font-semibold text-frf-terracotta hover:underline">
            + New Invitation
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Invited Email</th>
                <th className="px-4 py-2.5">Role Template</th>
                <th className="px-4 py-2.5">Expires</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {invites.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-frf-forest/60">
                    No invitations created yet.
                  </td>
                </tr>
              ) : (
                invites.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-2.5 font-medium">{inv.email}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{inv.templateSlug}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {inv.expiresAt.toISOString().slice(0, 10)}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={inv.acceptedAt ? 'APPROVED' : 'PENDING'} label={inv.acceptedAt ? 'Accepted' : 'Pending'} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
