import { asc } from 'drizzle-orm';
import { createStaffInvitationAction } from '@/app/(admin)/admin/actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { RolePermissionPicker } from '@/components/console/RolePermissionPicker';
import { StepUpVerifyBanner } from '@/components/console/StepUpVerifyBanner';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminInviteStaffPage({
  searchParams,
}: {
  searchParams: Promise<{ vendor?: string; error?: string }>;
}) {
  await requirePermission('users:manage');
  const sp = await searchParams;
  const db = getDb();
  const vendors = await db
    .select({ id: schema.vendors.id, name: schema.vendors.businessName })
    .from(schema.vendors)
    .orderBy(asc(schema.vendors.businessName));

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Invite Team Member or Vendor"
        description="Pick a starting role to pre-select permissions, then check or uncheck any action you want to customize."
        backHref="/admin/staff"
        backLabel="Back to Team & Access"
      />

      {sp.error === 'STEP_UP_AUTH_REQUIRED' ? (
        <StepUpVerifyBanner returnPath="/admin/staff/invite" />
      ) : sp.error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900">
          {sp.error}
        </div>
      ) : null}

      <form
        action={createStaffInvitationAction}
        className="space-y-6 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs sm:p-6"
      >
        <div className="max-w-xl">
          <label
            htmlFor="invite-email"
            className="mb-1 block text-xs font-semibold text-frf-forest"
          >
            Google Email Address *
          </label>
          <input
            id="invite-email"
            required
            type="email"
            name="email"
            placeholder="teammate@gmail.com"
            className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 text-sm focus:border-frf-terracotta focus:outline-none"
          />
          <p className="mt-1 text-[11px] text-stone-500">
            Team members and vendors sign in using Google (phone-only logins cannot access the
            console).
          </p>
        </div>

        <div className="border-t border-stone-200/80 pt-5">
          <RolePermissionPicker
            mode="invite"
            vendors={vendors}
            initialVendorId={sp.vendor ?? ''}
            initialRoleSlug={sp.vendor ? 'vendor' : 'order_manager'}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200/80 pt-4">
          <p className="text-[11px] text-stone-600">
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
