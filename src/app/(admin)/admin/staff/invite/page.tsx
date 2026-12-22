import { asc } from 'drizzle-orm';
import { createStaffInvitationAction } from '@/app/(admin)/admin/actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { ROLE_TEMPLATES } from '@/lib/auth/permissions';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminInviteStaffPage({
  searchParams,
}: {
  searchParams: Promise<{ vendor?: string }>;
}) {
  await requirePermission('users:manage');
  const sp = await searchParams;
  const db = getDb();
  const vendors = await db
    .select({ id: schema.vendors.id, name: schema.vendors.businessName })
    .from(schema.vendors)
    .orderBy(asc(schema.vendors.businessName));

  const primaryTemplates = [
    'super_admin',
    'administrator',
    'catalog_manager',
    'catalog_reviewer',
    'order_manager',
    'fulfillment_staff',
    'customer_support',
    'finance_manager',
    'marketing_manager',
    'vendor',
  ];

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Invite Team Member or Vendor"
        description="Pre-approve a Google email and pick their role. Once invited, they sign in with Google to activate access."
        backHref="/admin/staff"
        backLabel="Back to Team & Access"
      />

      <form
        action={createStaffInvitationAction}
        className="max-w-3xl space-y-5 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold text-frf-forest">
              Google Email Address *
            </label>
            <input
              required
              type="email"
              name="email"
              placeholder="teammate@gmail.com"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 text-sm"
            />
            <p className="mt-1 text-[11px] text-frf-forest/60">
              Team members and vendors must sign in with Google (phone-only logins cannot access the
              console).
            </p>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Role *</label>
            <select
              name="template_slug"
              defaultValue={sp.vendor ? 'vendor' : 'order_manager'}
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              {primaryTemplates.map((slug) => {
                const tpl = ROLE_TEMPLATES[slug];
                if (!tpl) return null;
                return (
                  <option key={slug} value={slug}>
                    {tpl.label} ({tpl.permissions.length} permissions)
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">
              Farm / Vendor Account (Only for Vendor role)
            </label>
            <select
              name="vendor_id"
              defaultValue={sp.vendor ?? ''}
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="">None — First Rain Team Member</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-lg bg-frf-cream/55 p-3.5">
          <p className="font-bold text-frf-forest">What Each Role Can Do</p>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {primaryTemplates.map((slug) => {
              const tpl = ROLE_TEMPLATES[slug];
              if (!tpl) return null;
              return (
                <li key={slug} className="text-[11px] text-frf-forest/75">
                  <strong className="text-frf-forest">{tpl.label}:</strong> {tpl.description}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-frf-forest/10 pt-4">
          <p className="text-[11px] text-frf-forest/65">
            Invites expire automatically after 7 days if unused. Ask them to sign in with Google at{' '}
            <code className="rounded bg-frf-cream px-1">/login</code>.
          </p>
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Create Invite
          </button>
        </div>
      </form>
    </div>
  );
}
