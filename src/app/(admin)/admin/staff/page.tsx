import { desc, eq, sql } from 'drizzle-orm';
import { AlertTriangle, ArrowRight, CheckCircle2, Mail, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { resendStaffInvitationEmailAction } from '@/app/(admin)/admin/actions';
import {
  ConsolePageHeader,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { StepUpVerifyBanner } from '@/components/console/StepUpVerifyBanner';
import { requirePermission } from '@/lib/auth/guards';
import { ALL_PERMISSIONS, ROLE_TEMPLATES } from '@/lib/auth/permissions';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminStaffPage({
  searchParams,
}: {
  searchParams: Promise<{
    invited?: string;
    resent?: string;
    emailed?: string;
    email_error?: string;
    error?: string;
  }>;
}) {
  await requirePermission('users:manage');
  const sp = await searchParams;
  const db = getDb();

  const now = new Date();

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
        title="Team & Access Control"
        description="Invite team members or village vendors by Google email and control exactly what each person can view or edit."
        actions={
          <Link
            href="/admin/staff/invite"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <UserPlus className="h-4 w-4" />
            Invite Member / Vendor
          </Link>
        }
      />

      {sp.error === 'STEP_UP_AUTH_REQUIRED' ? (
        <StepUpVerifyBanner returnPath="/admin/staff" />
      ) : sp.error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900">
          {sp.error}
        </div>
      ) : null}

      {sp.invited && sp.emailed === '0' ? (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Invite created for <strong>{sp.invited}</strong>, but the invitation email failed to
            send ({sp.email_error ?? 'provider error'}). Click <strong>Resend Email</strong> below
            or ask them to sign in with Google at <code className="rounded bg-white px-1">/login</code>.
          </span>
        </div>
      ) : sp.invited ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            Invite created and email sent to <strong>{sp.invited}</strong> (valid for 7 days). They
            can click the link in their email or sign in with Google at{' '}
            <code className="rounded bg-white px-1">/login</code> to activate their access.
          </span>
        </div>
      ) : null}

      {sp.resent && sp.emailed === '0' ? (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Could not resend invitation email to <strong>{sp.resent}</strong> (
            {sp.email_error ?? 'provider error'}).
          </span>
        </div>
      ) : sp.resent ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            Invitation email resent to <strong>{sp.resent}</strong>.
          </span>
        </div>
      ) : null}

      {/* Active Team & Vendor Accounts */}
      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            Active Team &amp; Vendor Accounts ({staffMembers.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Google Email</th>
                <th className="px-4 py-2.5">Account Type</th>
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
                        Vendor Account
                      </span>
                    ) : (
                      <span className="rounded bg-frf-forest/10 px-2 py-0.5 text-[10px] font-bold text-frf-forest">
                        Team / Admin
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold">
                    {u.permCount} / {ALL_PERMISSIONS.size}
                  </td>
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
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Expires On</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {invites.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-frf-forest/60">
                    No invitations created yet.
                  </td>
                </tr>
              ) : (
                invites.map((inv) => {
                  const isPending = !inv.acceptedAt && inv.expiresAt > now;
                  return (
                    <tr key={inv.id}>
                      <td className="px-4 py-2.5 font-medium">{inv.email}</td>
                      <td className="px-4 py-2.5 text-xs font-medium text-frf-forest">
                        {ROLE_TEMPLATES[inv.templateSlug]?.label ?? inv.templateSlug}
                        {Array.isArray(inv.permissionsJson) && inv.permissionsJson.length > 0 && (
                          <span className="ml-1.5 rounded bg-frf-cream px-1.5 py-0.5 text-[10px] font-semibold text-frf-terracotta">
                            {inv.permissionsJson.length} permissions
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px]">
                        {inv.expiresAt.toISOString().slice(0, 10)}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge
                          status={
                            inv.acceptedAt
                              ? 'APPROVED'
                              : inv.expiresAt <= now
                                ? 'EXPIRED'
                                : 'PENDING'
                          }
                          label={
                            inv.acceptedAt
                              ? 'Accepted'
                              : inv.expiresAt <= now
                                ? 'Expired'
                                : 'Pending'
                          }
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {isPending ? (
                          <form action={resendStaffInvitationEmailAction}>
                            <input type="hidden" name="invitation_id" value={inv.id} />
                            <button
                              type="submit"
                              className="inline-flex items-center gap-1 rounded-md border border-frf-forest/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta"
                            >
                              <Mail className="h-3 w-3" />
                              Resend Email
                            </button>
                          </form>
                        ) : (
                          <span className="text-[11px] text-frf-forest/40">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
