import { asc } from 'drizzle-orm';
import { createProductPageAction } from '@/app/(admin)/admin/catalog-actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { ProductMediaGalleryField } from '@/components/console/ProductMediaGalleryField';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getCentralMediaLibrary } from '@/lib/media/library';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function AdminCreateProductPage() {
  await requirePermission('products:write');
  const db = getDb();

  const [vendors, categories, profiles, mediaLibrary] = await Promise.all([
    db.select().from(schema.vendors).orderBy(asc(schema.vendors.businessName)),
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
    db.select().from(schema.shippingProfiles).orderBy(asc(schema.shippingProfiles.name)),
    getCentralMediaLibrary(),
  ]);

  const todayIso = getTodayIstIso();
  const sixMonthsIso = addDaysIso(todayIso, 180);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Create Product"
        description="Dedicated full-page product creation workspace. Configure catalog metadata, centralized media gallery, initial variant pricing, and opening FEFO harvest batch."
        backHref="/admin/products"
        backLabel="Back to Products"
      />

      <form action={createProductPageAction} className="space-y-6">
        {/* 1. Basic Information */}
        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <h2 className="font-heading text-sm font-bold text-frf-forest">1. Basic Information</h2>
          <p className="mt-0.5 text-xs text-frf-forest/60">
            Storefront product identity, village provenance, and ingredients.
          </p>
          <div className="mt-4 grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-frf-forest">Product Title *</label>
              <input
                name="title"
                required
                placeholder="e.g. Sun-Dried Guntur Red Chilli Powder"
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Subtitle / Tagline</label>
              <input
                name="subtitle"
                placeholder="Single-origin stone-ground village spice"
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
              <label className="mb-1 block font-semibold text-frf-forest">
                Village Producer / Vendor *
              </label>
              <select
                name="vendor_id"
                required
                className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.businessName} ({v.village})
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

            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Village Origin *</label>
              <input
                name="village_origin"
                required
                defaultValue="Guntur Village"
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">State Origin *</label>
              <input
                name="state_origin"
                required
                defaultValue="Andhra Pradesh"
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">
                Storage Instructions
              </label>
              <input
                name="storage_instructions"
                placeholder="Store in a cool, dry place away from sunlight"
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block font-semibold text-frf-forest">Ingredients *</label>
              <input
                name="ingredients"
                required
                placeholder="100% pure single-origin sun-dried chillies. No preservatives or artificial colors."
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block font-semibold text-frf-forest">
                Product Description *
              </label>
              <textarea
                name="description_md"
                required
                rows={4}
                placeholder="Describe harvest craft, tasting notes, and farm story..."
                className="w-full rounded-lg border border-frf-forest/20 p-3 text-sm"
              />
            </div>
          </div>
        </section>

        {/* 2. Centralized Media Gallery */}
        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            2. Product Images &amp; Media Gallery
          </h2>
          <p className="mt-0.5 mb-4 text-xs text-frf-forest/60">
            Pick reusable assets from the Media Library, reorder gallery images, and designate the
            Primary storefront image.
          </p>
          <ProductMediaGalleryField
            initialImages={[]}
            libraryOptions={mediaLibrary.map((m) => ({
              url: m.url,
              filename: m.filename,
              altText: m.altText,
            }))}
          />
        </section>

        {/* 3. Initial Variant, Pricing & GST */}
        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            3. Initial Variant, Pricing &amp; Statutory GST
          </h2>
          <p className="mt-0.5 text-xs text-frf-forest/60">
            You can add additional pack sizes or export PET variants on the Product Detail page
            after saving.
          </p>
          <div className="mt-4 grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Variant Label *</label>
              <input
                name="variant_label"
                required
                placeholder="e.g. 500 ml Glass Jar"
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">SKU *</label>
              <input
                name="sku"
                required
                placeholder="FRF-CHILLI-500G"
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">MRP (₹) *</label>
              <input
                name="mrp_rupees"
                type="number"
                step="1"
                min="1"
                required
                placeholder="399"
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
                placeholder="349"
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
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
                <option value="PET_EXPORT">PET Export Jar</option>
                <option value="POUCH">Kraft Pouch</option>
                <option value="TIN">Food-grade Tin</option>
                <option value="BOX">Gift Box</option>
              </select>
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
              <label className="mb-1 block font-semibold text-frf-forest">GST Rate *</label>
              <select
                name="gst_rate_bps"
                defaultValue="500"
                className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
              >
                <option value="0">0% (Exempt / Unbranded grain)</option>
                <option value="500">5% (Spices, oils, millets)</option>
                <option value="1200">12% (Ghee, pickles)</option>
                <option value="1800">18% (Gift boxes / value-added)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-semibold text-frf-forest">Net (g) *</label>
                <input
                  name="net_weight_grams"
                  type="number"
                  required
                  defaultValue={500}
                  className="h-10 w-full rounded-lg border border-frf-forest/20 px-2.5 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-frf-forest">Gross (g) *</label>
                <input
                  name="gross_weight_grams"
                  type="number"
                  required
                  defaultValue={620}
                  className="h-10 w-full rounded-lg border border-frf-forest/20 px-2.5 font-mono"
                />
              </div>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="inline-flex items-center gap-2 font-semibold text-frf-forest">
                <input type="checkbox" name="is_trial_size" className="h-4 w-4 accent-frf-forest" />
                Mark this variant as a Trial / Starter Pack
              </label>
            </div>
          </div>
        </section>

        {/* 4. Opening Harvest Batch & Export Compliance */}
        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            4. Opening FEFO Harvest Batch &amp; Export Settings
          </h2>
          <div className="mt-4 grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Batch Code *</label>
              <input
                name="batch_code"
                required
                placeholder="FRF-CHILLI-2612A"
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
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Shelf Life (days)</label>
              <input
                name="shelf_life_days"
                type="number"
                defaultValue={180}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">
                Min Shippable Domestic (d)
              </label>
              <input
                name="min_shippable_days"
                type="number"
                defaultValue={15}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">
                Min Shippable Export (d)
              </label>
              <input
                name="min_shippable_days_intl"
                type="number"
                defaultValue={75}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Export HS Code</label>
              <input
                name="export_hs_code"
                placeholder="e.g. 09042211"
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="inline-flex items-center gap-2 font-semibold text-frf-forest">
                <input
                  type="checkbox"
                  name="is_export_eligible"
                  className="h-4 w-4 accent-frf-forest"
                />
                Eligible for Friday Weekly International Export Batches
              </label>
            </div>
          </div>
        </section>

        {/* Submit Actions Bar */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-frf-forest/10 pt-4">
          <button
            type="submit"
            name="intent"
            value="draft"
            className="h-10 rounded-lg border border-frf-forest/25 bg-white px-5 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
          >
            Save as Draft
          </button>
          <button
            type="submit"
            name="intent"
            value="publish"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Publish Live Product
          </button>
        </div>
      </form>
    </div>
  );
}
