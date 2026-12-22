import { asc, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { updateProductPageAction } from '@/app/(admin)/admin/catalog-actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { ProductMediaGalleryField } from '@/components/console/ProductMediaGalleryField';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getCentralMediaLibrary } from '@/lib/media/library';

export const dynamic = 'force-dynamic';

export default async function AdminEditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission('products:write');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [[product], vendors, categories, mediaLibrary] = await Promise.all([
    db.select().from(schema.products).where(eq(schema.products.id, id)).limit(1),
    db.select().from(schema.vendors).orderBy(asc(schema.vendors.businessName)),
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
    getCentralMediaLibrary(),
  ]);

  if (!product) notFound();

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={`Edit: ${product.title}`}
        description="Dedicated product editing workspace. Update copy, category, village origin, media gallery ordering, export settings, and publication status."
        backHref={`/admin/products/${id}`}
        backLabel="Back to Product Overview"
      />

      <form action={updateProductPageAction} className="space-y-6">
        <input type="hidden" name="product_id" value={product.id} />

        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <h2 className="font-heading text-sm font-bold text-frf-forest">1. Product Details</h2>
          <div className="mt-4 grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-frf-forest">Product Title *</label>
              <input
                name="title"
                required
                defaultValue={product.title}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Subtitle</label>
              <input
                name="subtitle"
                defaultValue={product.subtitle ?? ''}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Category *</label>
              <select
                name="category_id"
                defaultValue={product.categoryId}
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
              <label className="mb-1 block font-semibold text-frf-forest">Producer *</label>
              <select
                name="vendor_id"
                defaultValue={product.vendorId}
                className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.businessName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Approval Status *</label>
              <select
                name="approval_status"
                defaultValue={product.approvalStatus}
                className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
              >
                <option value="DRAFT">Draft</option>
                <option value="PENDING_REVIEW">Pending Review</option>
                <option value="APPROVED">Approved / Live</option>
                <option value="REJECTED">Rejected</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Village Origin *</label>
              <input
                name="village_origin"
                required
                defaultValue={product.villageOrigin}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">State Origin *</label>
              <input
                name="state_origin"
                required
                defaultValue={product.stateOrigin}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">
                Storage Instructions
              </label>
              <input
                name="storage_instructions"
                defaultValue={product.storageInstructions ?? ''}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block font-semibold text-frf-forest">Ingredients *</label>
              <input
                name="ingredients"
                required
                defaultValue={product.ingredients}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block font-semibold text-frf-forest">Description *</label>
              <textarea
                name="description_md"
                required
                rows={5}
                defaultValue={product.descriptionMd}
                className="w-full rounded-lg border border-frf-forest/20 p-3 text-sm"
              />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            2. Media Gallery &amp; Primary Image
          </h2>
          <p className="mt-0.5 mb-4 text-xs text-frf-forest/60">
            Select existing images from the centralized Media Library, reorder, or change the
            primary storefront image.
          </p>
          <ProductMediaGalleryField
            initialImages={product.imageUrlsJson ?? []}
            libraryOptions={mediaLibrary.map((m) => ({
              url: m.url,
              filename: m.filename,
              altText: m.altText,
            }))}
          />
        </section>

        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            3. Shelf Life &amp; Export Compliance
          </h2>
          <div className="mt-4 grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Shelf Life (days)</label>
              <input
                name="shelf_life_days"
                type="number"
                required
                defaultValue={product.shelfLifeDays}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">
                Min Shippable Dom (d)
              </label>
              <input
                name="min_shippable_days"
                type="number"
                required
                defaultValue={product.minShippableDays}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">
                Min Shippable Intl (d)
              </label>
              <input
                name="min_shippable_days_intl"
                type="number"
                required
                defaultValue={product.minShippableDaysIntl}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Export HS Code</label>
              <input
                name="export_hs_code"
                defaultValue={product.exportHsCode ?? ''}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="inline-flex items-center gap-2 font-semibold text-frf-forest">
                <input
                  type="checkbox"
                  name="is_export_eligible"
                  defaultChecked={product.isExportEligible}
                  className="h-4 w-4 accent-frf-forest"
                />
                Eligible for Friday Weekly International Export Batches
              </label>
            </div>
          </div>
        </section>

        <div className="flex justify-end gap-2.5 border-t border-frf-forest/10 pt-4">
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-6 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Save Product Changes
          </button>
        </div>
      </form>
    </div>
  );
}
