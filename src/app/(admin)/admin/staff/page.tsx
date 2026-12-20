import { asc, desc } from 'drizzle-orm';
import { requirePermission } from '@/lib/auth/guards';
import { ROLE_TEMPLATES } from '@/lib/auth/permissions';
import { getDb, schema } from '@/lib/db';
import { createStaffInvitationAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function AdminStaffPage() {
  await requirePermission('users:manage');
  const db = getDb();

  const [invites, vendors] = await Promise.all([
    db.select().from(schema.invitations).orderBy(desc(schema.invitations.createdAt)).limit(30),
    db
      .select({ id: schema.vendors.id, name: schema.vendors.businessName })
      .from(schema.vendors)
      .orderBy(asc(schema.vendors.businessName)),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-heading text-2xl font-bold text-frf-forest">
          Invite-Only Staff &amp; Vendor Onboarding
        </h1>
        <p className="mt-1 text-sm text-frf-forest/70">
          Privileged accounts require a verified Google OAuth sign-in matching an open invitation
          below. Phone OTP elevation is blocked at the server layer.
        </p>
      </div>

      <form
        action={createStaffInvitationAction}
        className="frf-paper-card grid gap-4 rounded-2xl p-5 sm:grid-cols-4"
      >
        <input
          required
          type="email"
          name="email"
          placeholder="Google email to invite"
          className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3 text-sm text-frf-forest"
        />
        <select
          name="template_slug"
          className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3 text-sm text-frf-forest"
        >
          {Object.keys(ROLE_TEMPLATES).map((slug) => (
            <option key={slug} value={slug}>
              {slug}
            </option>
          ))}
        </select>
        <select
          name="vendor_id"
          className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3 text-sm text-frf-forest"
        >
          <option value="">No vendor scope (Staff)</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="h-11 rounded-full bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
        >
          Create 7-Day Invite
        </button>
      </form>

      <div className="frf-paper-card overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-frf-cream-dark/60 text-frf-forest/75 uppercase">
            <tr>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Template</th>
              <th className="px-4 py-3">Expires</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-frf-forest/10">
            {invites.map((inv) => (
              <tr key={inv.id}>
                <td className="px-4 py-3 font-medium">{inv.email}</td>
                <td className="px-4 py-3 font-mono">{inv.templateSlug}</td>
                <td className="px-4 py-3">{inv.expiresAt.toISOString().slice(0, 10)}</td>
                <td className="px-4 py-3 font-semibold">
                  {inv.acceptedAt ? 'ACCEPTED' : 'PENDING'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
