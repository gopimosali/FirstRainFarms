import { desc, eq } from 'drizzle-orm';
import { Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  EmptyState,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireVendorScope } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function VendorProductsPage() {
  const { vendorId } = await requireVendorScope('products:read');
  const db = getDb();

  const products = await db
    .select({
      product: schema.products,
      categoryName: schema.categories.name,
    })
    .from(schema.products)
    .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
    .where(eq(schema.products.vendorId, vendorId))
    .orderBy(desc(schema.products.updatedAt));

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="My Products"
        description="Submit new village harvests for First Rain Farms quality review and keep your product descriptions & media up to date."
        actions={
          <Link
            href="/vendor/products/create"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <Plus className="h-4 w-4" />
            Submit New Product
          </Link>
        }
      />

      {products.length === 0 ? (
        <EmptyState
          title="No products submitted yet"
          description="Submit your first village harvest product for catalog approval."
          actionHref="/vendor/products/create"
          actionLabel="Submit Product"
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Shelf Life</th>
                <th className="px-4 py-2.5">Approval Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {products.map(({ product, categoryName }) => (
                <tr key={product.id} className="hover:bg-frf-cream/30">
                  <td className="px-4 py-3 font-semibold text-frf-forest">{product.title}</td>
                  <td className="px-4 py-3 text-frf-forest/75">{categoryName}</td>
                  <td className="px-4 py-3 font-mono">{product.shelfLifeDays} days</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={product.approvalStatus} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/vendor/products/${product.id}/edit`}
                      className="inline-flex items-center gap-1 rounded-md border border-frf-forest/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
