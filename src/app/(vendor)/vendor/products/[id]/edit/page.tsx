import { and, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { vendorUpdateProductAction } from '@/app/(vendor)/vendor/actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { ProductMediaGalleryField } from '@/components/console/ProductMediaGalleryField';
import { requireVendorScope } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getCentralMediaLibrary } from '@/lib/media/library';

export const dynamic = 'force-dynamic';

export default async function VendorEditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { vendorId } = await requireVendorScope('products:write');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [[product], vendorMedia] = await Promise.all([
    db
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.id, id), eq(schema.products.vendorId, vendorId)))
      .limit(1),
    getCentralMediaLibrary({ vendorId }),
  ]);

  if (!product) notFound();

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={`Edit: ${product.title}`}
        description="Update product details and gallery media. Scoped strictly to your producer account."
        backHref="/vendor/products"
        backLabel="Back to My Products"
      />

      <form action={vendorUpdateProductAction} className="space-y-5">
        <input type="hidden" name="product_id" value={product.id} />

        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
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
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-frf-forest">Ingredients *</label>
              <input
                name="ingredients"
                required
                defaultValue={product.ingredients}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-frf-forest">
                Storage Instructions
              </label>
              <input
                name="storage_instructions"
                defaultValue={product.storageInstructions ?? ''}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-frf-forest">Description *</label>
              <textarea
                name="description_md"
                required
                rows={4}
                defaultValue={product.descriptionMd}
                className="w-full rounded-lg border border-frf-forest/20 p-3"
              />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <h2 className="mb-3 font-heading text-sm font-bold text-frf-forest">Product Gallery</h2>
          <ProductMediaGalleryField
            initialImages={product.imageUrlsJson ?? []}
            libraryOptions={vendorMedia.map((m) => ({ url: m.url, filename: m.filename }))}
          />
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Save Changes
          </button>
        </div>
      </form>
    </div>
  );
}
