import { asc, sql } from 'drizzle-orm';
import { Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  EmptyState,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireAnyPermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminCategoriesPage() {
  const session = await requireAnyPermission(['products:read', 'categories:manage']);
  const canWrite = session.permissions.has('categories:manage');
  const db = getDb();

  const [categories, counts] = await Promise.all([
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder), asc(schema.categories.name)),
    db
      .select({
        categoryId: schema.products.categoryId,
        cnt: sql<number>`count(*)::int`,
      })
      .from(schema.products)
      .groupBy(schema.products.categoryId),
  ]);

  const countMap = new Map(counts.map((c) => [c.categoryId, c.cnt]));
  const nameMap = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="Categories & Subcategories"
        description="Organize your catalog taxonomy, storefront collection slugs, parent-child hierarchy, and display order."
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

      {categories.length === 0 ? (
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
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Slug</th>
                <th className="px-4 py-2.5">Parent</th>
                <th className="px-4 py-2.5 text-right">Sort Order</th>
                <th className="px-4 py-2.5 text-right">Products</th>
                <th className="px-4 py-2.5">Status</th>
                {canWrite && <th className="px-4 py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {categories.map((cat) => (
                <tr key={cat.id} className="hover:bg-frf-cream/30">
                  <td className="px-4 py-2.5 font-semibold text-frf-forest">{cat.name}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-frf-forest/70">
                    /{cat.slug}
                  </td>
                  <td className="px-4 py-2.5 text-frf-forest/70">
                    {cat.parentId ? (nameMap.get(cat.parentId) ?? '—') : 'Top-level'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono">{cat.sortOrder}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold">
                    <Link
                      href={`/admin/products?category=${cat.id}`}
                      className="text-frf-forest hover:text-frf-terracotta hover:underline"
                    >
                      {countMap.get(cat.id) ?? 0}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={cat.isActive ? 'ACTIVE' : 'ARCHIVED'} label={cat.isActive ? 'Active' : 'Hidden'} />
                  </td>
                  {canWrite && (
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        href={`/admin/categories/${cat.id}/edit`}
                        className="inline-flex items-center gap-1 rounded-md border border-frf-forest/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </Link>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
