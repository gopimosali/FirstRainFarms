import { asc, eq } from 'drizzle-orm';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { updateProductApprovalAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function AdminCatalogPage() {
  await requirePermission('products:write');
  const db = getDb();

  const rows = await db
    .select({
      product: schema.products,
      vendor: schema.vendors,
      category: schema.categories,
    })
    .from(schema.products)
    .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
    .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
    .orderBy(asc(schema.products.title));

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-2xl font-bold text-frf-forest">Catalog &amp; Approvals</h1>
      <div className="frf-paper-card overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-frf-cream-dark/60 text-frf-forest/75 uppercase">
            <tr>
              <th className="px-4 py-3">Product</th>
              <th className="px-4 py-3">Producer</th>
              <th className="px-4 py-3">Export</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-frf-forest/10">
            {rows.map(({ product, vendor, category }) => (
              <tr key={product.id}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-frf-forest">{product.title}</p>
                  <p className="text-[11px] text-frf-forest/60">
                    {category.name} · {product.villageOrigin}
                  </p>
                </td>
                <td className="px-4 py-3">{vendor.businessName}</td>
                <td className="px-4 py-3">{product.isExportEligible ? 'Eligible' : 'Domestic'}</td>
                <td className="px-4 py-3 font-semibold">{product.approvalStatus}</td>
                <td className="px-4 py-3 text-right">
                  <form action={updateProductApprovalAction} className="inline-flex gap-1.5">
                    <input type="hidden" name="product_id" value={product.id} />
                    <button
                      type="submit"
                      name="next_status"
                      value="APPROVED"
                      className="rounded-full bg-frf-forest px-3 py-1 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                    >
                      Approve
                    </button>
                    <button
                      type="submit"
                      name="next_status"
                      value="ARCHIVED"
                      className="rounded-full border border-frf-forest/20 px-3 py-1 text-[11px] font-semibold text-frf-forest"
                    >
                      Archive
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
