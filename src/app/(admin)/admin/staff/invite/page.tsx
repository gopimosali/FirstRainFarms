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
        title="Invite Staff Member or Village Producer"
        description="Privileged access requires a verified Google OAuth email matching an active 7-day invitation. Phone OTP accounts are blocked from staff elevation."
        backHref="/admin/staff"
        backLabel="Back to Staff & Permissions"
      />

      <form
        action={createStaffInvitationAction}
        className="max-w-3xl space-y-5 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold text-frf-forest">
              Verified Google Email Address *
            </label>
            <input
              required
              type="email"
              name="email"
              placeholder="teammate@gmail.com"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Role Template *</label>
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
                    {tpl.label} ({tpl.permissions.length} perms)
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">
              Vendor Row Scope (Required only for Vendor role)
            </label>
            <select
              name="vendor_id"
              defaultValue={sp.vendor ?? ''}
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="">Internal Platform Staff (No vendor scope)</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-lg bg-frf-cream/55 p-3.5">
          <p className="font-bold text-frf-forest">Available Role Templates</p>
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

        <div className="flex justify-end border-t border-frf-forest/10 pt-4">
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Create 7-Day Invitation
          </button>
        </div>
      </form>
    </div>
  );
}
