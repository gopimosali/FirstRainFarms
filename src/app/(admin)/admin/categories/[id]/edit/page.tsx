import { asc, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { updateCategoryAction } from '@/app/(admin)/admin/catalog-actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminEditCategoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission('categories:manage');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [[category], allCategories] = await Promise.all([
    db.select().from(schema.categories).where(eq(schema.categories.id, id)).limit(1),
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
  ]);

  if (!category) notFound();

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={`Edit Category: ${category.name}`}
        description="Update the category name, web link, parent category, or store visibility."
        backHref="/admin/categories"
        backLabel="Back to Categories"
      />

      <form
        action={updateCategoryAction}
        className="max-w-2xl space-y-4 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs"
      >
        <input type="hidden" name="id" value={category.id} />

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Category Name *</label>
            <input
              name="name"
              required
              defaultValue={category.name}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Web Link (URL) *</label>
            <input
              name="slug"
              required
              defaultValue={category.slug}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Parent Category</label>
            <select
              name="parent_id"
              defaultValue={category.parentId ?? ''}
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="">None (Top-Level)</option>
              {allCategories
                .filter((c) => c.id !== category.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Sort Order</label>
            <input
              name="sort_order"
              type="number"
              defaultValue={category.sortOrder}
              min={0}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 font-semibold text-frf-forest">
          <input
            type="checkbox"
            name="is_active"
            defaultChecked={category.isActive}
            className="h-4 w-4 accent-frf-forest"
          />
          Active on Storefront
        </label>

        <div className="flex justify-end border-t border-frf-forest/10 pt-4">
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Save Category
          </button>
        </div>
      </form>
    </div>
  );
}
