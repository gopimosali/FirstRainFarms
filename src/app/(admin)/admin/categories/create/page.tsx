import { asc, isNull } from 'drizzle-orm';
import { createCategoryAction } from '@/app/(admin)/admin/catalog-actions';
import { ConsolePageHeader } from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminCreateCategoryPage({
  searchParams,
}: {
  searchParams: Promise<{ parent?: string; error?: string }>;
}) {
  await requirePermission('categories:manage');
  const sp = await searchParams;
  const db = getDb();
  // Enforce strict 2-level hierarchy: only top-level categories can be selected as a parent
  const topLevelCategories = await db
    .select()
    .from(schema.categories)
    .where(isNull(schema.categories.parentId))
    .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.name));

  const defaultParentId =
    sp.parent && topLevelCategories.some((c) => c.id === sp.parent) ? sp.parent : '';

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={defaultParentId ? 'Create Subcategory' : 'Create Category'}
        description="Add a top-level store aisle or a 2nd-level subcategory (e.g. Fresh Produce › Drumsticks)."
        backHref="/admin/categories"
        backLabel="Back to Categories"
      />

      {sp.error && (
        <div className="max-w-2xl rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {sp.error}
        </div>
      )}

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
              placeholder={defaultParentId ? 'e.g. Drumsticks' : 'e.g. Fresh Produce'}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Web Link (URL) *</label>
            <input
              name="slug"
              required
              pattern="[a-z0-9-]+"
              placeholder={defaultParentId ? 'e.g. drumsticks' : 'e.g. fresh-produce'}
              className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
            />
            <p className="mt-1 text-[11px] text-frf-forest/55">
              Lowercase letters, numbers, and hyphens only.
            </p>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">
              Parent Category (Optional)
            </label>
            <select
              name="parent_id"
              defaultValue={defaultParentId}
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="">None (Top-Level Category)</option>
              {topLevelCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {!c.isActive ? ' (Hidden)' : ''}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-frf-forest/55">
              Only top-level aisles can be parents (max 2 levels).
            </p>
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
            {defaultParentId ? 'Create Subcategory' : 'Create Category'}
          </button>
        </div>
      </form>
    </div>
  );
}
