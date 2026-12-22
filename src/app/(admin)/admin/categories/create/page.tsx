import { asc } from 'drizzle-orm';
import { createCategoryAction } from '@/app/(admin)/admin/catalog-actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminCreateCategoryPage() {
  await requirePermission('categories:manage');
  const db = getDb();
  const categories = await db
    .select()
    .from(schema.categories)
    .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.name));

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Create Category"
        description="Add a top-level category or nested subcategory for storefront filtering and catalog organization."
        backHref="/admin/categories"
        backLabel="Back to Categories"
      />

      <form
        action={createCategoryAction}
        className="max-w-2xl space-y-4 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Category Name *</label>
            <input
              name="name"
              required
              placeholder="e.g. Cold-Pressed Oils"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Web Link (URL) *</label>
            <input
              name="slug"
              required
              placeholder="e.g. cold-pressed-oils"
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">
              Parent Category (Optional)
            </label>
            <select
              name="parent_id"
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="">None (Top-Level Category)</option>
              {categories.map((c) => (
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
              defaultValue={10}
              min={0}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 font-semibold text-frf-forest">
          <input
            type="checkbox"
            name="is_active"
            defaultChecked
            className="h-4 w-4 accent-frf-forest"
          />
          Active on Storefront
        </label>

        <div className="flex justify-end border-t border-frf-forest/10 pt-4">
          <button
            type="submit"
            className="h-10 rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Create Category
          </button>
        </div>
      </form>
    </div>
  );
}
