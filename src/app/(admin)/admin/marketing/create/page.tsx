import { createPromotionAction } from '@/app/(admin)/admin/marketing-actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function AdminCreatePromotionPage() {
  await requirePermission('promotions:manage');
  const todayIso = getTodayIstIso();
  const nextMonthIso = addDaysIso(todayIso, 30);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Create Coupon / Promotion"
        description="Configure non-stackable harvest coupons with row-locked atomic usage caps and minimum cart thresholds."
        backHref="/admin/marketing"
        backLabel="Back to Marketing"
      />

      <form
        action={createPromotionAction}
        className="max-w-2xl space-y-4 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Coupon Code *</label>
            <input
              name="code"
              required
              placeholder="e.g. HARVEST10"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono uppercase"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Discount Type *</label>
            <select
              name="type"
              defaultValue="PERCENT_OFF"
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="PERCENT_OFF">Percentage Off (%)</option>
              <option value="FLAT_OFF">Flat Amount Off (₹)</option>
              <option value="FREE_SHIPPING">Free Shipping</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">
              Value (% for Percent Off, ₹ for Flat Off) *
            </label>
            <input
              name="value"
              type="number"
              min={0}
              required
              defaultValue={10}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Min Cart Value (₹)</label>
            <input
              name="min_cart_rupees"
              type="number"
              min={0}
              defaultValue={999}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">
              Max Discount Cap (₹, Optional)
            </label>
            <input
              name="max_discount_rupees"
              type="number"
              min={1}
              placeholder="e.g. 500"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Funded By</label>
            <select
              name="funded_by"
              defaultValue="PLATFORM"
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="PLATFORM">First Rain Farms (Platform)</option>
              <option value="VENDOR">Village Producer (Vendor)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Total Usage Limit</label>
            <input
              name="usage_limit_total"
              type="number"
              min={1}
              placeholder="Unlimited if blank"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Per-Customer Limit</label>
            <input
              name="usage_limit_per_user"
              type="number"
              min={1}
              defaultValue={1}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Starts Date *</label>
            <input
              name="starts_at"
              type="date"
              required
              defaultValue={todayIso}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Ends Date *</label>
            <input
              name="ends_at"
              type="date"
              required
              defaultValue={nextMonthIso}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-frf-forest/10 pt-4">
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Publish Coupon
          </button>
        </div>
      </form>
    </div>
  );
}
