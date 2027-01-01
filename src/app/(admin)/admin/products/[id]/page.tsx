import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { CheckCircle2, ExternalLink, Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  adjustBatchStockAction,
  createHarvestBatchAction,
  updateProductApprovalAction,
  updateVariantPricingAction,
} from '@/app/(admin)/admin/actions';
import {
  ConsolePageHeader,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { MtoWindowQuickControl } from '@/components/console/MtoWindowQuickControl';
import { requirePermission } from '@/lib/auth/guards';
import { evaluateSeasonalWindow } from '@/lib/catalog/seasonal';
import { remainingMadeToOrderCapacity } from '@/lib/checkout/made-to-order-rules';
import { getDb, schema } from '@/lib/db';
import { getProductSeasonalInterestCounts } from '@/lib/seasonal-interest/queries';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function AdminProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePermission('products:read');
  const canWrite = session.permissions.has('products:write');
  const canApprove = session.permissions.has('products:approve');
  const canAdjust = session.permissions.has('inventory:adjust');
  const canReadCustomers = session.permissions.has('customers:read');

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [row] = await db
    .select({
      product: schema.products,
      vendor: schema.vendors,
      category: schema.categories,
    })
    .from(schema.products)
    .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
    .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
    .where(eq(schema.products.id, id))
    .limit(1);

  if (!row) notFound();

  const variants = await db
    .select()
    .from(schema.productVariants)
    .where(eq(schema.productVariants.productId, id))
    .orderBy(asc(schema.productVariants.salePricePaise));

  const variantIds = variants.map((v) => v.id);
  const activeMtoVariantIds = variants.filter((v) => v.isMadeToOrder && v.isActive).map((v) => v.id);
  const [batches, openMtoWindows, seasonalInterestCounts] = await Promise.all([
    variantIds.length > 0
      ? db
          .select()
          .from(schema.productBatches)
          .where(inArray(schema.productBatches.variantId, variantIds))
          .orderBy(desc(schema.productBatches.harvestDate))
      : Promise.resolve([]),
    activeMtoVariantIds.length > 0
      ? db
          .select({
            capacity: schema.madeToOrderWindows.capacity,
            reserved: schema.madeToOrderWindows.reserved,
            committed: schema.madeToOrderWindows.committed,
          })
          .from(schema.madeToOrderWindows)
          .where(
            and(
              inArray(schema.madeToOrderWindows.variantId, activeMtoVariantIds),
              eq(schema.madeToOrderWindows.status, 'OPEN'),
            ),
          )
      : Promise.resolve([]),
    row.product.isSeasonal
      ? getProductSeasonalInterestCounts(row.product.id)
      : Promise.resolve({ total: 0, pending: 0, notified: 0 }),
  ]);
  const mtoAvailableTotal = openMtoWindows.reduce(
    (sum, w) => sum + remainingMadeToOrderCapacity(w),
    0,
  );

  const batchesByVariant = new Map<string, typeof batches>();
  for (const b of batches) {
    const arr = batchesByVariant.get(b.variantId) ?? [];
    arr.push(b);
    batchesByVariant.set(b.variantId, arr);
  }

  const todayIso = getTodayIstIso();
  const sixMonthsIso = addDaysIso(todayIso, 180);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={row.product.title}
        description={`${row.category.name} · Producer: ${row.vendor.businessName} (${row.product.villageOrigin}, ${row.product.stateOrigin})`}
        backHref="/admin/products"
        backLabel="Back to Products"
        actions={
          <>
            <StatusBadge status={row.product.approvalStatus} />
            <Link
              href={`/products/${row.product.slug}`}
              target="_blank"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
            >
              Storefront PDP
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            {canWrite && (
              <>
                <Link
                  href={`/admin/products/${id}/edit`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-frf-forest/25 bg-white px-3 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Product
                </Link>
                <Link
                  href={`/admin/products/${id}/variants/create`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
                >
                  <Plus className="h-4 w-4" />
                  Add Variant
                </Link>
              </>
            )}
          </>
        }
      />

      {/* 1-Click Pause / Resume for Made-to-Order Harvest Products */}
      {canWrite && activeMtoVariantIds.length > 0 && (
        <MtoWindowQuickControl
          productId={row.product.id}
          initialAvailableTotal={mtoAvailableTotal}
          variantCount={activeMtoVariantIds.length}
        />
      )}

      {/* Top Grid: Product Metadata + Media Gallery + Moderation Controls */}
      <div className="grid gap-5 xl:grid-cols-3">
        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-frf-forest/10 pb-3">
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Catalog Specifications &amp; Provenance
            </h2>
            {canApprove && (
              <form action={updateProductApprovalAction} className="inline-flex flex-wrap items-center gap-1.5">
                <input type="hidden" name="product_id" value={row.product.id} />
                {row.product.approvalStatus === 'APPROVED' ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Published &amp; Live
                    </span>
                    <button
                      type="submit"
                      name="next_status"
                      value="DRAFT"
                      className="rounded-md border border-frf-forest/20 bg-white px-3 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                    >
                      Unpublish to Draft
                    </button>
                    <button
                      type="submit"
                      name="next_status"
                      value="ARCHIVED"
                      className="rounded-md border border-frf-forest/20 bg-white px-3 py-1 text-[11px] font-semibold text-frf-forest/75 hover:bg-frf-cream"
                    >
                      Archive
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="submit"
                      name="next_status"
                      value="APPROVED"
                      className="rounded-md bg-frf-forest px-3 py-1 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                    >
                      {row.product.approvalStatus === 'ARCHIVED'
                        ? 'Restore & Publish'
                        : 'Approve & Publish'}
                    </button>
                    {row.product.approvalStatus === 'PENDING_REVIEW' && (
                      <button
                        type="submit"
                        name="next_status"
                        value="REJECTED"
                        className="rounded-md border border-rose-300 bg-rose-50 px-3 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        Reject
                      </button>
                    )}
                    {(row.product.approvalStatus === 'REJECTED' ||
                      row.product.approvalStatus === 'ARCHIVED') && (
                      <button
                        type="submit"
                        name="next_status"
                        value="DRAFT"
                        className="rounded-md border border-frf-forest/20 bg-white px-3 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                      >
                        {row.product.approvalStatus === 'ARCHIVED'
                          ? 'Restore to Draft'
                          : 'Move to Draft'}
                      </button>
                    )}
                    {row.product.approvalStatus !== 'ARCHIVED' && (
                      <button
                        type="submit"
                        name="next_status"
                        value="ARCHIVED"
                        className="rounded-md border border-frf-forest/20 px-3 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                      >
                        Archive
                      </button>
                    )}
                  </>
                )}
              </form>
            )}
          </div>
          <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-[11px] text-frf-forest/55">Web Link</dt>
              <dd className="font-mono font-semibold text-frf-forest">{row.product.slug}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-frf-forest/55">Export Eligibility</dt>
              <dd className="font-semibold text-frf-forest">
                {row.product.isExportEligible
                  ? `Eligible (HS ${row.product.exportHsCode ?? '—'})`
                  : 'Domestic Only'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-frf-forest/55">Shelf Life &amp; Shipping Window</dt>
              <dd className="font-mono text-frf-forest">
                {row.product.shelfLifeDays}d · Min Dom {row.product.minShippableDays}d
                {row.product.isExportEligible ? ` · Intl ${row.product.minShippableDaysIntl}d` : ''}
              </dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <dt className="text-[11px] text-frf-forest/55">Seasonal Harvest Schedule</dt>
              <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-frf-forest">
                {row.product.isSeasonal ? (
                  (() => {
                    const seasonal = evaluateSeasonalWindow(row.product, todayIso);
                    return (
                      <>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            seasonal.status === 'IN_SEASON'
                              ? 'bg-emerald-100 text-emerald-800'
                              : seasonal.status === 'UPCOMING'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-frf-forest/10 text-frf-forest/75'
                          }`}
                        >
                          {seasonal.badgeLabel}
                        </span>
                        <span className="font-mono text-[11px] text-frf-forest/75">
                          {row.product.seasonStartsOn} → {row.product.seasonEndsOn}
                          {row.product.estimatedDispatchDate
                            ? ` · Dispatch ${row.product.estimatedDispatchDate}`
                            : ''}
                        </span>
                        <span className="text-[11px] text-frf-forest/70">
                          ({seasonal.status === 'IN_SEASON'
                            ? 'Ordering open'
                            : seasonal.status === 'UPCOMING'
                              ? 'Ordering locked until start date'
                              : 'Season ended — ordering locked'})
                        </span>
                        <span className="rounded-full bg-frf-cream px-2.5 py-0.5 text-[11px] font-semibold text-frf-forest">
                          {seasonalInterestCounts.pending} waiting · {seasonalInterestCounts.total}{' '}
                          interested
                        </span>
                        {canReadCustomers && seasonalInterestCounts.total > 0 && (
                          <Link
                            href={`/admin/seasonal-interest?product_id=${row.product.id}`}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-frf-terracotta hover:underline"
                          >
                            View Interested Buyers →
                          </Link>
                        )}
                      </>
                    );
                  })()
                ) : (
                  <span className="font-medium text-frf-forest/75">Year-round product</span>
                )}
              </dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <dt className="text-[11px] text-frf-forest/55">Ingredients</dt>
              <dd className="mt-0.5 text-frf-forest/85">{row.product.ingredients}</dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <dt className="text-[11px] text-frf-forest/55">Description</dt>
              <dd className="mt-0.5 whitespace-pre-line text-frf-forest/85">
                {row.product.descriptionMd}
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between border-b border-frf-forest/10 pb-3">
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Linked Media ({row.product.imageUrlsJson?.length ?? 0})
            </h2>
            {canWrite && (
              <Link
                href={`/admin/products/${id}/edit`}
                className="text-xs font-semibold text-frf-terracotta hover:underline"
              >
                Manage gallery →
              </Link>
            )}
          </div>
          {row.product.imageUrlsJson && row.product.imageUrlsJson.length > 0 ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              {row.product.imageUrlsJson.map((url, idx) => (
                <div
                  key={url}
                  className="relative aspect-square overflow-hidden rounded-lg border border-frf-forest/12 bg-frf-cream/50"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" className="h-full w-full object-cover" />
                  {idx === 0 && (
                    <span className="absolute left-1.5 top-1.5 rounded bg-frf-forest px-1.5 py-0.5 text-[10px] font-bold text-frf-ochre">
                      Primary
                    </span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-xs text-frf-forest/60">
              No gallery images linked yet. Edit product to attach images from the Media Library.
            </p>
          )}
        </section>
      </div>

      {/* Variants & FEFO Harvest Batches */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-base font-bold text-frf-forest">
            Pack Sizes ({variants.length}) &amp; Harvest Stock Batches
          </h2>
          {canWrite && (
            <Link
              href={`/admin/products/${id}/variants/create`}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-frf-forest px-3 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Variant
            </Link>
          )}
        </div>

        {variants.map((variant) => {
          const vBatches = batchesByVariant.get(variant.id) ?? [];
          const totalAvail = vBatches.reduce(
            (sum, b) => sum + Math.max(0, b.onHand - b.reserved),
            0,
          );

          return (
            <div
              key={variant.id}
              className="rounded-xl border border-frf-forest/12 bg-white p-4 shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-frf-forest/10 pb-3">
                <div>
                  <p className="text-sm font-bold text-frf-forest">
                    {variant.label}{' '}
                    <span className="font-mono text-xs font-normal text-frf-forest/65">
                      ({variant.sku})
                    </span>
                  </p>
                  <p className="text-xs text-frf-forest/65">
                    {variant.packagingType} · HSN {variant.hsnCode} · GST{' '}
                    {(variant.gstRateBps / 100).toFixed(0)}% · Net {variant.netWeightGrams}g /
                    Gross {variant.grossWeightGrams}g · Available:{' '}
                    <strong className="text-frf-forest">{totalAvail}</strong>
                  </p>
                </div>

                {canWrite && (
                  <form
                    action={updateVariantPricingAction}
                    className="flex flex-wrap items-center gap-2 text-xs"
                  >
                    <input type="hidden" name="variant_id" value={variant.id} />
                    <label className="flex items-center gap-1 text-[11px] text-frf-forest/70">
                      MRP ₹
                      <input
                        name="mrp_rupees"
                        type="number"
                        step="1"
                        min="1"
                        defaultValue={Math.round(variant.mrpPaise / 100)}
                        className="h-8 w-20 rounded-lg border border-frf-forest/20 px-2 font-mono text-xs"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-[11px] text-frf-forest/70">
                      Sale ₹
                      <input
                        name="sale_price_rupees"
                        type="number"
                        step="1"
                        min="1"
                        defaultValue={Math.round(variant.salePricePaise / 100)}
                        className="h-8 w-20 rounded-lg border border-frf-forest/20 px-2 font-mono text-xs"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-frf-forest">
                      <input
                        type="checkbox"
                        name="is_active"
                        defaultChecked={variant.isActive}
                        className="h-3.5 w-3.5 accent-frf-forest"
                      />
                      Active
                    </label>
                    <button
                      type="submit"
                      className="h-8 rounded-lg bg-frf-forest px-3 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                    >
                      Save ({formatInrFromPaise(variant.salePricePaise)})
                    </button>
                  </form>
                )}
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[11px] uppercase text-frf-forest/60">
                    <tr>
                      <th className="py-1.5 pr-3">Batch Code</th>
                      <th className="py-1.5 pr-3">Harvest → Expiry</th>
                      <th className="py-1.5 pr-3">Status</th>
                      <th className="py-1.5 pr-3">In Stock / Held / Available</th>
                      {canAdjust && <th className="py-1.5 text-right">Adjust Stock</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-frf-forest/8">
                    {vBatches.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2 pr-3 font-mono font-bold text-frf-forest">
                          <Link
                            href={`/batch/${b.batchCode}`}
                            target="_blank"
                            className="hover:text-frf-terracotta hover:underline"
                          >
                            {b.batchCode}
                          </Link>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px]">
                          {b.harvestDate} → {b.expiryDate}
                        </td>
                        <td className="py-2 pr-3">
                          <StatusBadge status={b.status} />
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums">
                          {b.onHand} / {b.reserved} /{' '}
                          <strong className="text-frf-forest">
                            {Math.max(0, b.onHand - b.reserved)}
                          </strong>
                        </td>
                        {canAdjust && (
                          <td className="py-2 text-right">
                            <form
                              action={adjustBatchStockAction}
                              className="inline-flex flex-wrap items-center justify-end gap-1.5"
                            >
                              <input type="hidden" name="batch_id" value={b.id} />
                              <input
                                name="delta"
                                type="number"
                                required
                                placeholder="+10 or -2"
                                className="h-7 w-20 rounded-md border border-frf-forest/20 px-2 font-mono text-[11px]"
                              />
                              <input
                                name="note"
                                type="text"
                                placeholder="Reason / note"
                                className="h-7 w-36 rounded-md border border-frf-forest/20 px-2 text-[11px]"
                              />
                              <button
                                type="submit"
                                className="h-7 rounded-md border border-frf-forest/25 bg-white px-2.5 text-[11px] font-semibold text-frf-forest hover:bg-frf-forest hover:text-frf-cream"
                              >
                                Apply
                              </button>
                            </form>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {canAdjust && (
                <details className="mt-3 border-t border-frf-forest/8 pt-2.5">
                  <summary className="cursor-pointer text-xs font-semibold text-frf-terracotta hover:underline">
                    + Log Fresh Harvest Batch for {variant.sku}
                  </summary>
                  <form
                    action={createHarvestBatchAction}
                    className="mt-2.5 flex flex-wrap items-end gap-2.5 rounded-lg border border-frf-forest/12 bg-frf-cream/40 p-3 text-xs"
                  >
                    <input type="hidden" name="variant_id" value={variant.id} />
                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold">Batch Code *</label>
                      <input
                        name="batch_code"
                        required
                        placeholder={`B-${variant.sku.slice(0, 8)}-${todayIso.slice(0, 7)}`}
                        className="h-8 w-44 rounded-md border border-frf-forest/20 bg-white px-2 font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold">Harvest *</label>
                      <input
                        name="harvest_date"
                        type="date"
                        required
                        defaultValue={todayIso}
                        className="h-8 rounded-md border border-frf-forest/20 bg-white px-2"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold">Expiry *</label>
                      <input
                        name="expiry_date"
                        type="date"
                        required
                        defaultValue={sixMonthsIso}
                        className="h-8 rounded-md border border-frf-forest/20 bg-white px-2"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold">Qty *</label>
                      <input
                        name="on_hand"
                        type="number"
                        min={0}
                        required
                        defaultValue={20}
                        className="h-8 w-20 rounded-md border border-frf-forest/20 bg-white px-2 font-mono"
                      />
                    </div>
                    <button
                      type="submit"
                      className="h-8 rounded-md bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
                    >
                      Add Batch
                    </button>
                  </form>
                </details>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
