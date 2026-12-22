import { desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { updateProductApprovalAction } from '@/app/(admin)/admin/actions';
import {
  ConsolePageHeader,
  EmptyState,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function StaffApprovalsQueuePage() {
  await requirePermission('products:approve');
  const db = getDb();

  const items = await db
    .select({
      product: schema.products,
      vendorName: schema.vendors.businessName,
      categoryName: schema.categories.name,
    })
    .from(schema.products)
    .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
    .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
    .where(eq(schema.products.approvalStatus, 'PENDING_REVIEW'))
    .orderBy(desc(schema.products.createdAt));

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="Catalog Moderation Queue"
        description="Review village producer product submissions before publishing them live on the storefront."
      />

      {items.length === 0 ? (
        <EmptyState
          title="Moderation queue is clear"
          description="No vendor product submissions are waiting for review right now."
          actionHref="/admin/products"
          actionLabel="Browse Full Catalog"
        />
      ) : (
        <div className="space-y-3">
          {items.map(({ product, vendorName, categoryName }) => (
            <div
              key={product.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-frf-forest/12 bg-white p-4 text-xs shadow-2xs"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Link
                    href={`/admin/products/${product.id}`}
                    className="font-heading text-sm font-bold text-frf-forest hover:text-frf-terracotta hover:underline"
                  >
                    {product.title}
                  </Link>
                  <StatusBadge status={product.approvalStatus} />
                </div>
                <p className="text-frf-forest/65">
                  Producer: <strong>{vendorName}</strong> · Category: {categoryName} · Origin:{' '}
                  {product.villageOrigin}, {product.stateOrigin}
                </p>
              </div>
              <form action={updateProductApprovalAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="product_id" value={product.id} />
                <Link
                  href={`/admin/products/${product.id}`}
                  className="inline-flex h-8 items-center rounded-md border border-frf-forest/20 bg-white px-3 font-semibold text-frf-forest hover:bg-frf-cream"
                >
                  Inspect Full Listing
                </Link>
                <button
                  type="submit"
                  name="next_status"
                  value="APPROVED"
                  className="h-8 rounded-md bg-frf-forest px-3 font-semibold text-frf-cream hover:bg-frf-terracotta"
                >
                  Approve &amp; Publish
                </button>
                <button
                  type="submit"
                  name="next_status"
                  value="REJECTED"
                  className="h-8 rounded-md border border-rose-300 bg-rose-50 px-3 font-semibold text-rose-800 hover:bg-rose-100"
                >
                  Reject
                </button>
              </form>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
