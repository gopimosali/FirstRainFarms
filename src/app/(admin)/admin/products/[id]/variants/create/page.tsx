import { asc, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { createVariantForProductAction } from '@/app/(admin)/admin/catalog-actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function AdminCreateVariantPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission('products:write');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [[product], profiles] = await Promise.all([
    db.select().from(schema.products).where(eq(schema.products.id, id)).limit(1),
    db.select().from(schema.shippingProfiles).orderBy(asc(schema.shippingProfiles.name)),
  ]);

  if (!product) notFound();

  const todayIso = getTodayIstIso();
  const sixMonthsIso = addDaysIso(todayIso, 180);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={`Add Variant for ${product.title}`}
        description="Configure pack size, packaging type (Glass Jar / Export PET / Tin / Pouch), independent SKU, pricing, dimensions, and initial harvest batch."
        backHref={`/admin/products/${id}`}
        backLabel="Back to Product"
      />

      <form
        action={createVariantForProductAction}
        className="space-y-5 rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs"
      >
        <input type="hidden" name="product_id" value={product.id} />

        <div className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Variant Label *</label>
            <input
              name="label"
              required
              placeholder="e.g. 1 L Export PET Bottle"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">SKU *</label>
            <input
              name="sku"
              required
              placeholder="FRF-SKU-1L-PET"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono uppercase"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Packaging Type</label>
            <select
              name="packaging_type"
              defaultValue="GLASS_JAR"
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="GLASS_JAR">Glass Jar</option>
              <option value="PET_EXPORT">PET Export Jar / Bottle</option>
              <option value="POUCH">Kraft Pouch</option>
              <option value="TIN">Food-grade Tin</option>
              <option value="BOX">Gift Box</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Shipping Profile *</label>
            <select
              name="shipping_profile_id"
              required
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-frf-forest">MRP (₹) *</label>
            <input
              name="mrp_rupees"
              type="number"
              step="1"
              min="1"
              required
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Sale Price (₹) *</label>
            <input
              name="sale_price_rupees"
              type="number"
              step="1"
              min="1"
              required
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">HSN Code *</label>
            <input
              name="hsn_code"
              required
              defaultValue="0405"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">GST Rate *</label>
            <select
              name="gst_rate_bps"
              defaultValue="1200"
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="0">0%</option>
              <option value="500">5%</option>
              <option value="1200">12%</option>
              <option value="1800">18%</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Net Weight (g) *</label>
            <input
              name="net_weight_grams"
              type="number"
              required
              defaultValue={500}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Gross Weight (g) *</label>
            <input
              name="gross_weight_grams"
              type="number"
              required
              defaultValue={750}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">L (cm)</label>
              <input
                name="length_cm"
                type="number"
                defaultValue={12}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">W (cm)</label>
              <input
                name="width_cm"
                type="number"
                defaultValue={12}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">H (cm)</label>
              <input
                name="height_cm"
                type="number"
                defaultValue={16}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-2 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Variant Image URL</label>
            <input
              name="image_url"
              defaultValue={product.imageUrlsJson?.[0] ?? ''}
              placeholder="/products/..."
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Opening Batch Code *</label>
            <input
              name="batch_code"
              required
              placeholder="FRF-VAR-2612A"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono uppercase"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Harvest Date *</label>
            <input
              name="harvest_date"
              type="date"
              required
              defaultValue={todayIso}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Expiry Date *</label>
            <input
              name="expiry_date"
              type="date"
              required
              defaultValue={sixMonthsIso}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Opening Stock *</label>
            <input
              name="initial_stock"
              type="number"
              min={0}
              required
              defaultValue={25}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-frf-forest/10 pt-4">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-frf-forest">
            <input type="checkbox" name="is_trial_size" className="h-4 w-4 accent-frf-forest" />
            Trial / Starter Pack Variant
          </label>
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Create Variant &amp; Opening Batch
          </button>
        </div>
      </form>
    </div>
  );
}
