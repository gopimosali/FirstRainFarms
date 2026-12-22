import { asc } from 'drizzle-orm';
import { vendorCreateProductAction } from '@/app/(vendor)/vendor/actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { ProductMediaGalleryField } from '@/components/console/ProductMediaGalleryField';
import { requireVendorScope } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getCentralMediaLibrary } from '@/lib/media/library';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function VendorCreateProductPage() {
  const { vendorId } = await requireVendorScope('products:write');
  const db = getDb();

  const [categories, profiles, vendorMedia] = await Promise.all([
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
    db.select().from(schema.shippingProfiles).orderBy(asc(schema.shippingProfiles.name)),
    getCentralMediaLibrary({ vendorId }),
  ]);

  const todayIso = getTodayIstIso();
  const sixMonthsIso = addDaysIso(todayIso, 180);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Submit New Product for Review"
        description="Products submitted by village producers enter Pending Review until approved by the First Rain Farms catalog team."
        backHref="/vendor/products"
        backLabel="Back to My Products"
      />

      <form action={vendorCreateProductAction} className="space-y-5">
        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs">
          <h2 className="font-heading text-sm font-bold text-frf-forest">1. Product Details</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Product Title *</label>
              <input
                name="title"
                required
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Subtitle</label>
              <input
                name="subtitle"
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Category *</label>
              <select
                name="category_id"
                required
                className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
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
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-frf-forest">Ingredients *</label>
              <input
                name="ingredients"
                required
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-frf-forest">Description *</label>
              <textarea
                name="description_md"
                required
                rows={4}
                className="w-full rounded-lg border border-frf-forest/20 p-3"
              />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <h2 className="mb-3 font-heading text-sm font-bold text-frf-forest">2. Product Media</h2>
          <ProductMediaGalleryField
            initialImages={[]}
            libraryOptions={vendorMedia.map((m) => ({ url: m.url, filename: m.filename }))}
          />
        </section>

        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            3. Pack Size, Pricing &amp; Initial Harvest Batch
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Pack Label *</label>
              <input
                name="variant_label"
                required
                placeholder="e.g. 500 g Pouch"
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">SKU *</label>
              <input
                name="sku"
                required
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">MRP (₹) *</label>
              <input
                name="mrp_rupees"
                type="number"
                min={1}
                required
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Sale Price (₹) *</label>
              <input
                name="sale_price_rupees"
                type="number"
                min={1}
                required
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">HSN Code *</label>
              <input
                name="hsn_code"
                required
                defaultValue="0910"
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">GST % *</label>
              <select
                name="gst_rate_bps"
                defaultValue="500"
                className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
              >
                <option value="0">0%</option>
                <option value="500">5%</option>
                <option value="1200">12%</option>
                <option value="1800">18%</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Net (g) *</label>
              <input
                name="net_weight_grams"
                type="number"
                required
                defaultValue={500}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Gross (g) *</label>
              <input
                name="gross_weight_grams"
                type="number"
                required
                defaultValue={600}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Batch Code *</label>
              <input
                name="batch_code"
                required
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
              <label className="mb-1 block font-semibold text-frf-forest">Stock Qty *</label>
              <input
                name="initial_stock"
                type="number"
                min={0}
                required
                defaultValue={20}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Submit for Catalog Approval
          </button>
        </div>
      </form>
    </div>
  );
}
