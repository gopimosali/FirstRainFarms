import { asc, desc } from 'drizzle-orm';
import { Plus, Search } from 'lucide-react';
import Link from 'next/link';
import {
  BulkProductsTable,
  type ProductListRow,
} from '@/components/console/BulkProductsTable';
import {
  ConsolePageHeader,
  EmptyState,
  PaginationBar,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import {
  formatHierarchicalCategoryOptions,
  resolveCategoryTreeIds,
} from '@/lib/catalog/categories';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 20;

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    category?: string;
    vendor?: string;
    page?: string;
  }>;
}) {
  const session = await requirePermission('products:read');
  const canWrite = session.permissions.has('products:write');
  const canApprove = session.permissions.has('products:approve');
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().toLowerCase();
  const statusFilter = sp.status ?? '';
  const categoryFilter = sp.category ?? '';
  const vendorFilter = sp.vendor ?? '';
  const page = Math.max(1, Number(sp.page ?? 1) || 1);

  const db = getDb();
  const [products, variants, batches, categories, vendors] = await Promise.all([
    db.select().from(schema.products).orderBy(desc(schema.products.updatedAt)),
    db.select().from(schema.productVariants).orderBy(asc(schema.productVariants.salePricePaise)),
    db.select().from(schema.productBatches),
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
    db.select().from(schema.vendors).orderBy(asc(schema.vendors.businessName)),
  ]);

  const hierarchicalCategoryOptions = formatHierarchicalCategoryOptions(categories);
  const catMap = new Map(hierarchicalCategoryOptions.map((c) => [c.id, c.name]));
  const matchingCategoryIds = categoryFilter
    ? new Set(resolveCategoryTreeIds(categories, categoryFilter, 'id'))
    : null;
  const vendorMap = new Map(vendors.map((v) => [v.id, v.businessName]));

  const stockByVariant = new Map<string, number>();
  for (const b of batches) {
    if (b.status !== 'ACTIVE') continue;
    stockByVariant.set(
      b.variantId,
      (stockByVariant.get(b.variantId) ?? 0) + Math.max(0, b.onHand - b.reserved),
    );
  }

  const variantsByProduct = new Map<string, typeof variants>();
  for (const v of variants) {
    const arr = variantsByProduct.get(v.productId) ?? [];
    arr.push(v);
    variantsByProduct.set(v.productId, arr);
  }

  const allRows: ProductListRow[] = products
    .filter((p) => {
      if (statusFilter && p.approvalStatus !== statusFilter) return false;
      if (matchingCategoryIds && !matchingCategoryIds.has(p.categoryId)) return false;
      if (vendorFilter && p.vendorId !== vendorFilter) return false;
      if (q) {
        const pVars = variantsByProduct.get(p.id) ?? [];
        const hay = [
          p.title,
          p.slug,
          p.villageOrigin,
          catMap.get(p.categoryId) ?? '',
          vendorMap.get(p.vendorId) ?? '',
          ...pVars.map((v) => v.sku),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map((p) => {
      const pVars = variantsByProduct.get(p.id) ?? [];
      const activeVars = pVars.filter((v) => v.isActive);
      const minSale =
        activeVars.length > 0 ? Math.min(...activeVars.map((v) => v.salePricePaise)) : null;
      const minMrp =
        activeVars.length > 0 ? Math.min(...activeVars.map((v) => v.mrpPaise)) : null;
      const totalStock = pVars.reduce((sum, v) => sum + (stockByVariant.get(v.id) ?? 0), 0);

      return {
        id: p.id,
        title: p.title,
        slug: p.slug,
        primaryImage: p.imageUrlsJson?.[0] ?? pVars[0]?.imageUrl ?? null,
        categoryName: catMap.get(p.categoryId) ?? '—',
        vendorName: vendorMap.get(p.vendorId) ?? '—',
        primarySku: pVars[0]?.sku ?? 'NO-SKU',
        variantCount: pVars.length,
        minSalePricePaise: minSale,
        minMrpPaise: minMrp,
        totalAvailableStock: totalStock,
        approvalStatus: p.approvalStatus,
        isExportEligible: p.isExportEligible,
        updatedAtIso:
          p.updatedAt instanceof Date
            ? p.updatedAt.toISOString()
            : typeof p.updatedAt === 'string'
              ? p.updatedAt
              : '',
      };
    });

  const totalItems = allRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const pagedRows = allRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="Products"
        description="Manage all village farm products, pack sizes, stock levels, photos, and live store visibility."
        actions={
          <>
            <Link
              href="/admin/categories"
              className="inline-flex h-9 items-center rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
            >
              Categories
            </Link>
            <Link
              href="/admin/media"
              className="inline-flex h-9 items-center rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
            >
              Media Library
            </Link>
            {canWrite && (
              <Link
                href="/admin/products/create"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
              >
                <Plus className="h-4 w-4" />
                Add Product
              </Link>
            )}
          </>
        }
      />

      {/* Search & Filter Toolbar (snake_case URL params) */}
      <form
        method="GET"
        action="/admin/products"
        className="grid gap-2.5 rounded-xl border border-frf-forest/12 bg-white p-3 sm:grid-cols-2 lg:grid-cols-6"
      >
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-frf-forest/45" />
          <input
            type="search"
            name="q"
            defaultValue={sp.q ?? ''}
            placeholder="Search title, SKU, village..."
            className="h-9 w-full rounded-lg border border-frf-forest/18 bg-white pl-8 pr-3 text-xs"
          />
        </div>
        <select
          name="status"
          defaultValue={statusFilter}
          className="h-9 rounded-lg border border-frf-forest/18 bg-white px-2.5 text-xs"
        >
          <option value="">All Statuses</option>
          <option value="APPROVED">Approved / Live</option>
          <option value="PENDING_REVIEW">Pending Review</option>
          <option value="DRAFT">Draft</option>
          <option value="REJECTED">Rejected</option>
          <option value="ARCHIVED">Archived</option>
        </select>
        <select
          name="category"
          defaultValue={categoryFilter}
          className="h-9 rounded-lg border border-frf-forest/18 bg-white px-2.5 text-xs"
        >
          <option value="">All Categories</option>
          {hierarchicalCategoryOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          name="vendor"
          defaultValue={vendorFilter}
          className="h-9 rounded-lg border border-frf-forest/18 bg-white px-2.5 text-xs"
        >
          <option value="">All Vendors</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.businessName}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1.5">
          <button
            type="submit"
            className="h-9 flex-1 rounded-lg bg-frf-forest px-3 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Apply
          </button>
          {(q || statusFilter || categoryFilter || vendorFilter) && (
            <Link
              href="/admin/products"
              className="inline-flex h-9 items-center rounded-lg border border-frf-forest/20 px-2.5 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
            >
              Reset
            </Link>
          )}
        </div>
      </form>

      {pagedRows.length === 0 ? (
        <EmptyState
          title="No products match your filters"
          description="Try clearing search filters or create a new farm product with its opening harvest batch."
          actionHref={canWrite ? '/admin/products/create' : undefined}
          actionLabel="Add Product"
        />
      ) : (
        <>
          <BulkProductsTable rows={pagedRows} canApprove={canApprove} />
          <PaginationBar
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            baseHref="/admin/products"
            extraParams={{
              q: sp.q,
              status: sp.status,
              category: sp.category,
              vendor: sp.vendor,
            }}
          />
        </>
      )}
    </div>
  );
}
