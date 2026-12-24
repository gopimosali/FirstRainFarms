import { asc, isNull, sql } from 'drizzle-orm';
import { CornerDownRight, Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  EmptyState,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireAnyPermission } from '@/lib/auth/guards';
import { sortCategoriesHierarchically } from '@/lib/catalog/categories';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminCategoriesPage() {
  const session = await requireAnyPermission(['products:read', 'categories:manage']);
  const canWrite = session.permissions.has('categories:manage');
  const db = getDb();

  const [categories, counts] = await Promise.all([
    db
      .select()
      .from(schema.categories)
      .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.name)),
    db
      .select({
        categoryId: schema.products.categoryId,
        cnt: sql<number>`count(*)::int`,
      })
      .from(schema.products)
      .where(isNull(schema.products.deletedAt))
      .groupBy(schema.products.categoryId),
  ]);

  const directCountMap = new Map(counts.map((c) => [c.categoryId, c.cnt]));
  const totalCountMap = new Map<string, number>();
  for (const cat of categories) {
    const direct = directCountMap.get(cat.id) ?? 0;
    totalCountMap.set(cat.id, (totalCountMap.get(cat.id) ?? 0) + direct);
    if (cat.parentId) {
      totalCountMap.set(cat.parentId, (totalCountMap.get(cat.parentId) ?? 0) + direct);
    }
  }

  const ordered = sortCategoriesHierarchically(categories);

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="Categories & Subcategories"
        description="Organize top-level store aisles and 2nd-level subcategories (e.g. Fresh Produce › Drumsticks)."
        actions={
          canWrite ? (
            <Link
              href="/admin/categories/create"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              <Plus className="h-4 w-4" />
              Add Category
            </Link>
          ) : undefined
        }
      />

      {ordered.length === 0 ? (
        <EmptyState
          title="No categories yet"
          description="Create your first product category to organize farm products on the storefront."
          actionHref={canWrite ? '/admin/categories/create' : undefined}
          actionLabel="Create Category"
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Category / Subcategory</th>
                <th className="px-4 py-2.5">Web Link</th>
                <th className="px-4 py-2.5">Level</th>
                <th className="px-4 py-2.5 text-right">Sort Order</th>
                <th className="px-4 py-2.5 text-right">Products</th>
                <th className="px-4 py-2.5">Status</th>
                {canWrite && <th className="px-4 py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {ordered.map(({ category: cat, depth, parentName, parentIsActive, childCount }) => {
                const direct = directCountMap.get(cat.id) ?? 0;
                const total = totalCountMap.get(cat.id) ?? 0;
                const hiddenByParent = depth === 1 && cat.isActive && !parentIsActive;

                return (
                  <tr
                    key={cat.id}
                    className={depth === 1 ? 'bg-frf-cream/15 hover:bg-frf-cream/35' : 'hover:bg-frf-cream/30'}
                  >
                    <td className="px-4 py-2.5">
                      <div className={`flex items-center gap-1.5 ${depth === 1 ? 'pl-5' : ''}`}>
                        {depth === 1 && (
                          <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-frf-terracotta/70" />
                        )}
                        <span className={depth === 0 ? 'font-bold text-frf-forest' : 'font-medium text-frf-forest/90'}>
                          {cat.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-frf-forest/70">
                      /collections/{cat.slug}
                    </td>
                    <td className="px-4 py-2.5 text-frf-forest/70">
                      {depth === 0 ? (
                        <span>
                          Top-level{childCount > 0 ? ` (${childCount} sub)` : ''}
                        </span>
                      ) : (
                        <span className="text-frf-terracotta">Under {parentName ?? '—'}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{cat.sortOrder}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold">
                      <Link
                        href={`/admin/products?category=${cat.id}`}
                        className="text-frf-forest hover:text-frf-terracotta hover:underline"
                      >
                        {depth === 0 && total !== direct ? `${total} (${direct} direct)` : direct}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      {hiddenByParent ? (
                        <StatusBadge status="ARCHIVED" label="Parent Hidden" />
                      ) : (
                        <StatusBadge
                          status={cat.isActive ? 'ACTIVE' : 'ARCHIVED'}
                          label={cat.isActive ? 'Active' : 'Hidden'}
                        />
                      )}
                    </td>
                    {canWrite && (
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {depth === 0 && (
                            <Link
                              href={`/admin/categories/create?parent=${cat.id}`}
                              className="inline-flex items-center gap-1 rounded-md border border-frf-terracotta/30 bg-frf-cream/50 px-2 py-1 text-[11px] font-semibold text-frf-terracotta hover:bg-frf-terracotta hover:text-white"
                            >
                              <Plus className="h-3 w-3" />
                              Sub
                            </Link>
                          )}
                          <Link
                            href={`/admin/categories/${cat.id}/edit`}
                            className="inline-flex items-center gap-1 rounded-md border border-frf-forest/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </Link>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
