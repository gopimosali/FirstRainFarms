import { createVendorAction } from '@/app/(admin)/admin/vendor-actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { FULFILLMENT_MODE_OPTIONS } from '@/lib/shipping/fulfillment-labels';

export const dynamic = 'force-dynamic';

export default async function AdminCreateVendorPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requirePermission('vendors:manage');
  const sp = await searchParams;

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Register Village Farmer / Producer Group"
        description="Add a village farmer, family, or producer group we source harvests from. First Rain Farms handles food safety & FSSAI under our own license."
        backHref="/admin/vendors"
        backLabel="Back to Village Producers"
      />

      {sp.error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900"
        >
          Could not register vendor: {sp.error}
        </div>
      )}

      <form
        action={createVendorAction}
        className="space-y-5 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Business / Farm Name *</label>
            <input
              name="business_name"
              required
              placeholder="e.g. Krishna Valley Desi Dairy Collective"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Contact Person *</label>
            <input
              name="contact_name"
              required
              placeholder="Farmer / Collective Lead Name"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Contact Email *</label>
            <input
              name="contact_email"
              type="email"
              required
              placeholder="producer@example.com"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Contact Phone *</label>
            <input
              name="contact_phone"
              required
              placeholder="+919876543210"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Village *</label>
            <input
              name="village"
              required
              placeholder="e.g. Mangalagiri"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">District *</label>
            <input
              name="district"
              required
              placeholder="e.g. Guntur"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">State *</label>
            <input
              name="state"
              required
              defaultValue="Andhra Pradesh"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Pickup PIN Code *</label>
            <input
              name="pickup_pincode"
              required
              pattern="\d{6}"
              placeholder="522001"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">
              Who Packs &amp; Ships Orders? *
            </label>
            <select
              name="fulfillment_mode"
              defaultValue="HUB_CONSOLIDATED"
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              {FULFILLMENT_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.createLabel}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-frf-forest/60">
              Recommended: producer sends harvest to First Rain, and our team packs &amp; ships to
              customers.
            </p>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">
              Platform Commission (bps, 1500 = 15%)
            </label>
            <input
              name="commission_bps"
              type="number"
              min={0}
              max={5000}
              defaultValue={1500}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <details className="rounded-xl border border-frf-forest/12 bg-frf-cream/40 px-4 py-3">
              <summary className="cursor-pointer font-semibold text-frf-forest">
                Optional: Producer’s Own FSSAI License (not needed for farmers)
              </summary>
              <p className="mt-1 text-[11px] text-frf-forest/65">
                Leave blank for village farmers and farmer groups — First Rain Farms holds the
                catalog FSSAI license in Store Settings. Fill in only if this supplier is an
                external licensed mill or FPO.
              </p>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">
                    Producer FSSAI License # (optional)
                  </label>
                  <input
                    name="fssai_license_no"
                    placeholder="Leave blank unless supplier has one"
                    className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">
                    Producer FSSAI Expiry Date (optional)
                  </label>
                  <input
                    name="fssai_expires_at"
                    type="date"
                    className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-3"
                  />
                </div>
              </div>
            </details>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Tax Model</label>
            <select
              name="tax_model"
              defaultValue="PRINCIPAL_INVENTORY"
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="PRINCIPAL_INVENTORY">Principal Inventory (First Rain Seller of Record)</option>
              <option value="MARKETPLACE_ECO">Marketplace ECO (Requires Vendor GSTIN)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">GSTIN (Optional)</label>
            <input
              name="gstin"
              placeholder="Required only for Marketplace ECO"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono uppercase"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Initial Status</label>
            <select
              name="status"
              defaultValue="ACTIVE"
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="ACTIVE">Active</option>
              <option value="PENDING_APPROVAL">Pending Approval</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1 block font-semibold text-frf-forest">Village Origin Story</label>
            <textarea
              name="origin_story_md"
              rows={3}
              placeholder="Tell customers about the village craft, soil, and harvest methods..."
              className="w-full rounded-lg border border-frf-forest/20 p-3"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-frf-forest/10 pt-4">
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Register Village Producer
          </button>
        </div>
      </form>
    </div>
  );
}
