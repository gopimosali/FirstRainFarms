import { eq } from 'drizzle-orm';
import { vendorUpdateProfileAction } from '@/app/(vendor)/vendor/actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { requireAnyVendorScope } from '@/lib/auth/guards';
import { VENDOR_ALLOWED_PERMISSIONS } from '@/lib/auth/permissions';
import { getDb, schema } from '@/lib/db';
import { describeVendorFssai } from '@/lib/vendors/fssai';

export const dynamic = 'force-dynamic';

export default async function VendorProfilePage() {
  const { vendorId } = await requireAnyVendorScope(Array.from(VENDOR_ALLOWED_PERMISSIONS));
  const db = getDb();
  const [vendor] = await db
    .select()
    .from(schema.vendors)
    .where(eq(schema.vendors.id, vendorId))
    .limit(1);

  if (!vendor) return null;

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Farm & Producer Profile"
        description={`${vendor.businessName} · ${vendor.village}, ${vendor.district}, ${vendor.state}`}
      />

      <form
        action={vendorUpdateProfileAction}
        className="max-w-2xl space-y-4 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Contact Person *</label>
            <input
              name="contact_name"
              required
              defaultValue={vendor.contactName}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Contact Phone *</label>
            <input
              name="contact_phone"
              required
              defaultValue={vendor.contactPhone}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">FSSAI License #</label>
            <input
              disabled
              value={describeVendorFssai(vendor)}
              className="h-10 w-full rounded-lg border border-frf-forest/10 bg-frf-cream/50 px-3 font-mono text-frf-forest/70"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">FSSAI Valid Until</label>
            <input
              disabled
              value={vendor.fssaiExempt ? 'Not applicable' : (vendor.fssaiExpiresAt ?? '—')}
              className="h-10 w-full rounded-lg border border-frf-forest/10 bg-frf-cream/50 px-3 font-mono text-frf-forest/70"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold text-frf-forest">Village Origin Story</label>
            <textarea
              name="origin_story_md"
              rows={4}
              defaultValue={vendor.originStoryMd ?? ''}
              className="w-full rounded-lg border border-frf-forest/20 p-3"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-frf-forest/10 pt-4">
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Save Farm Profile
          </button>
        </div>
      </form>
    </div>
  );
}
