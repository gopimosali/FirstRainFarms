import { asc, desc, eq } from 'drizzle-orm';
import { PackagePlus, PlusCircle } from 'lucide-react';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';
import {
  adjustBatchStockAction,
  createHarvestBatchAction,
  createProductWithInitialBatchAction,
  updateProductApprovalAction,
  updateVariantPricingAction,
} from '../actions';

export const dynamic = 'force-dynamic';

export default async function AdminCatalogPage() {
  const session = await requirePermission('products:write');
  const canApprove = session.permissions.has('products:approve');
  const canAdjustInventory = session.permissions.has('inventory:adjust');
  const db = getDb();

  const [rows, allVariants, allBatches, allVendors, allCategories, allProfiles] = await Promise.all([
    db
      .select({
        product: schema.products,
        vendor: schema.vendors,
        category: schema.categories,
      })
      .from(schema.products)
      .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
      .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
      .orderBy(asc(schema.products.title)),
    db.select().from(schema.productVariants).orderBy(asc(schema.productVariants.salePricePaise)),
    db.select().from(schema.productBatches).orderBy(desc(schema.productBatches.harvestDate)),
    db.select().from(schema.vendors).orderBy(asc(schema.vendors.businessName)),
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
    db.select().from(schema.shippingProfiles).orderBy(asc(schema.shippingProfiles.name)),
  ]);

  const variantsByProduct = new Map<string, typeof allVariants>();
  for (const v of allVariants) {
    const arr = variantsByProduct.get(v.productId) ?? [];
    arr.push(v);
    variantsByProduct.set(v.productId, arr);
  }

  const batchesByVariant = new Map<string, typeof allBatches>();
  for (const b of allBatches) {
    const arr = batchesByVariant.get(b.variantId) ?? [];
    arr.push(b);
    batchesByVariant.set(b.variantId, arr);
  }

  const todayIso = getTodayIstIso();
  const sixMonthsIso = addDaysIso(todayIso, 180);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-frf-forest">
          Catalog, Pricing &amp; Harvest Batch Stock
        </h1>
        <p className="mt-1 text-sm text-frf-forest/70">
          Add new farm products, adjust variant MRP/sale prices, restock harvest batches, and
          approve listings — every inventory change is logged to the immutable movement ledger.
        </p>
      </div>

      {/* Add New Product + Initial Variant + Initial Batch */}
      <details className="frf-paper-card rounded-2xl border border-frf-forest/15 bg-white p-5">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-heading text-base font-bold text-frf-forest">
          <span className="inline-flex items-center gap-2">
            <PackagePlus className="h-5 w-5 text-frf-terracotta" />
            Add New Farm Product + Initial Variant &amp; Harvest Batch
          </span>
          <span className="rounded-full bg-frf-cream px-3 py-1 text-xs font-semibold text-frf-forest">
            Expand Form
          </span>
        </summary>

        <form
          action={createProductWithInitialBatchAction}
          className="mt-5 grid gap-3 border-t border-frf-forest/10 pt-5 text-xs sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold text-frf-forest">Product Title *</label>
            <input
              name="title"
              required
              placeholder="e.g. Sun-Dried Guntur Red Chilli Powder"
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold text-frf-forest">Subtitle</label>
            <input
              name="subtitle"
              placeholder="Single-origin stone-ground village spice"
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Producer / Village *</label>
            <select
              name="vendor_id"
              required
              className="h-10 w-full rounded-xl border border-frf-forest/20 bg-white px-2.5"
            >
              {allVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.businessName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Category *</label>
            <select
              name="category_id"
              required
              className="h-10 w-full rounded-xl border border-frf-forest/20 bg-white px-2.5"
            >
              {allCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Shipping Profile *</label>
            <select
              name="shipping_profile_id"
              required
              className="h-10 w-full rounded-xl border border-frf-forest/20 bg-white px-2.5"
            >
              {allProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Image Path / URL</label>
            <input
              name="image_url"
              placeholder="/products/turmeric-250g.webp"
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Village Origin *</label>
            <input
              name="village_origin"
              required
              defaultValue="Guntur Village"
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">State Origin *</label>
            <input
              name="state_origin"
              required
              defaultValue="Andhra Pradesh"
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Ingredients *</label>
            <input
              name="ingredients"
              required
              placeholder="100% pure single-origin..."
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Shelf Life (days)</label>
            <input
              name="shelf_life_days"
              type="number"
              defaultValue={180}
              min={7}
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label className="mb-1 block font-semibold text-frf-forest">Description *</label>
            <textarea
              name="description_md"
              required
              rows={2}
              placeholder="Traditional small-batch harvest crafted directly by village producers..."
              className="w-full rounded-xl border border-frf-forest/20 p-3"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Variant Label *</label>
            <input
              name="variant_label"
              required
              placeholder="e.g. 500 g Pouch"
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">SKU *</label>
            <input
              name="sku"
              required
              placeholder="FRF-CHILLI-500G"
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3 font-mono uppercase"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">MRP (₹) *</label>
            <input
              name="mrp_rupees"
              type="number"
              step="1"
              min="1"
              required
              placeholder="350"
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Sale Price (₹) *</label>
            <input
              name="sale_price_rupees"
              type="number"
              step="1"
              min="1"
              required
              placeholder="299"
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-frf-forest">HSN Code *</label>
            <input
              name="hsn_code"
              required
              defaultValue="0910"
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">GST Rate *</label>
            <select
              name="gst_rate_bps"
              defaultValue="500"
              className="h-10 w-full rounded-xl border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="0">0% (Exempt / Unbranded grain)</option>
              <option value="500">5% (Spices, oils, millets)</option>
              <option value="1200">12% (Ghee, pickles)</option>
              <option value="1800">18% (Gift boxes / value-added)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Packaging</label>
            <select
              name="packaging_type"
              defaultValue="POUCH"
              className="h-10 w-full rounded-xl border border-frf-forest/20 bg-white px-2.5"
            >
              <option value="GLASS_JAR">Glass Jar</option>
              <option value="PET_EXPORT">PET Export Jar</option>
              <option value="POUCH">Kraft Pouch</option>
              <option value="TIN">Food-grade Tin</option>
              <option value="BOX">Gift Box</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Net (g)</label>
              <input
                name="net_weight_grams"
                type="number"
                required
                defaultValue={500}
                className="h-10 w-full rounded-xl border border-frf-forest/20 px-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Gross (g)</label>
              <input
                name="gross_weight_grams"
                type="number"
                required
                defaultValue={580}
                className="h-10 w-full rounded-xl border border-frf-forest/20 px-2"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Initial Batch Code *</label>
            <input
              name="batch_code"
              required
              placeholder="B-CHILLI-2026-01"
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3 font-mono uppercase"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Harvest Date *</label>
            <input
              name="harvest_date"
              type="date"
              required
              defaultValue={todayIso}
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Expiry Date *</label>
            <input
              name="expiry_date"
              type="date"
              required
              defaultValue={sixMonthsIso}
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-frf-forest">Opening Stock *</label>
            <input
              name="initial_stock"
              type="number"
              min={0}
              required
              defaultValue={25}
              className="h-10 w-full rounded-xl border border-frf-forest/20 px-3"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-4">
            <label className="inline-flex items-center gap-2 font-semibold text-frf-forest">
              <input type="checkbox" name="is_export_eligible" className="h-4 w-4 accent-frf-forest" />
              Eligible for Weekly Global Export Shipping
            </label>
            <button
              type="submit"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-frf-forest px-5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              <PlusCircle className="h-4 w-4" />
              Create Product &amp; Publish
            </button>
          </div>
        </form>
      </details>

      {/* Product Cards with Variant Pricing & Batch Stock Editors */}
      <div className="space-y-4">
        {rows.map(({ product, vendor, category }) => {
          const variants = variantsByProduct.get(product.id) ?? [];
          return (
            <div
              key={product.id}
              className="frf-paper-card rounded-2xl border border-frf-forest/15 bg-white p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-frf-forest/10 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading text-base font-bold text-frf-forest">
                      {product.title}
                    </h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        product.approvalStatus === 'APPROVED'
                          ? 'bg-frf-sage/15 text-frf-forest'
                          : 'bg-frf-ochre/25 text-frf-forest'
                      }`}
                    >
                      {product.approvalStatus}
                    </span>
                    {product.isExportEligible && (
                      <span className="rounded-full bg-frf-cream px-2 py-0.5 text-[10px] font-semibold text-frf-terracotta">
                        Export Eligible
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-frf-forest/65">
                    {category.name} · {vendor.businessName} · {product.villageOrigin},{' '}
                    {product.stateOrigin}
                  </p>
                </div>

                {canApprove && (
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
                )}
              </div>

              {/* Variants & Harvest Batches */}
              <div className="mt-4 space-y-4">
                {variants.map((variant) => {
                  const batches = batchesByVariant.get(variant.id) ?? [];
                  const totalAvail = batches.reduce(
                    (sum, b) => sum + Math.max(0, b.onHand - b.reserved),
                    0,
                  );

                  return (
                    <div
                      key={variant.id}
                      className="rounded-xl border border-frf-forest/10 bg-frf-cream/40 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-bold text-frf-forest">
                            {variant.label}{' '}
                            <span className="font-mono font-normal text-frf-forest/65">
                              ({variant.sku})
                            </span>
                          </p>
                          <p className="text-[11px] text-frf-forest/65">
                            HSN {variant.hsnCode} · GST {(variant.gstRateBps / 100).toFixed(0)}% ·{' '}
                            {variant.packagingType} · Available Stock:{' '}
                            <strong className="text-frf-forest">{totalAvail}</strong>
                          </p>
                        </div>

                        {/* Inline Variant Price Editor */}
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
                              className="h-8 w-20 rounded-lg border border-frf-forest/20 bg-white px-2 font-mono text-xs"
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
                              className="h-8 w-20 rounded-lg border border-frf-forest/20 bg-white px-2 font-mono text-xs"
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
                            className="rounded-full bg-frf-forest px-3 py-1 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                          >
                            Save Price ({formatInrFromPaise(variant.salePricePaise)})
                          </button>
                        </form>
                      </div>

                      {/* Harvest Batches Table */}
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-[11px]">
                          <thead className="text-frf-forest/65 uppercase">
                            <tr>
                              <th className="py-1.5 pr-3">Batch Code</th>
                              <th className="py-1.5 pr-3">Harvest → Expiry</th>
                              <th className="py-1.5 pr-3">On Hand / Reserved / Avail</th>
                              {canAdjustInventory && <th className="py-1.5 text-right">Adjust Stock</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-frf-forest/10">
                            {batches.map((b) => (
                              <tr key={b.id}>
                                <td className="py-2 pr-3 font-mono font-bold text-frf-forest">
                                  {b.batchCode}
                                </td>
                                <td className="py-2 pr-3">
                                  {b.harvestDate} → {b.expiryDate} ({b.status})
                                </td>
                                <td className="py-2 pr-3 tabular-nums">
                                  {b.onHand} / {b.reserved} /{' '}
                                  <strong className="text-frf-forest">
                                    {Math.max(0, b.onHand - b.reserved)}
                                  </strong>
                                </td>
                                {canAdjustInventory && (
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
                                        className="h-7 w-20 rounded-lg border border-frf-forest/20 bg-white px-2 font-mono text-[11px]"
                                      />
                                      <input
                                        name="note"
                                        type="text"
                                        placeholder="Note (e.g. Fresh churn)"
                                        className="h-7 w-36 rounded-lg border border-frf-forest/20 bg-white px-2 text-[11px]"
                                      />
                                      <button
                                        type="submit"
                                        className="rounded-full border border-frf-forest/25 bg-white px-2.5 py-1 font-semibold text-frf-forest hover:bg-frf-forest hover:text-frf-cream"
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

                      {/* Add New Harvest Batch under this variant */}
                      {canAdjustInventory && (
                        <details className="mt-2.5">
                          <summary className="cursor-pointer text-[11px] font-semibold text-frf-terracotta hover:underline">
                            + Add Fresh Harvest Batch for {variant.sku}
                          </summary>
                          <form
                            action={createHarvestBatchAction}
                            className="mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-frf-forest/15 bg-white p-3 text-[11px]"
                          >
                            <input type="hidden" name="variant_id" value={variant.id} />
                            <div>
                              <label className="mb-0.5 block font-semibold">Batch Code *</label>
                              <input
                                name="batch_code"
                                required
                                placeholder={`B-${variant.sku.slice(0, 8)}-${todayIso.slice(0, 7)}`}
                                className="h-8 w-40 rounded-lg border border-frf-forest/20 px-2 font-mono uppercase"
                              />
                            </div>
                            <div>
                              <label className="mb-0.5 block font-semibold">Harvest *</label>
                              <input
                                name="harvest_date"
                                type="date"
                                required
                                defaultValue={todayIso}
                                className="h-8 rounded-lg border border-frf-forest/20 px-2"
                              />
                            </div>
                            <div>
                              <label className="mb-0.5 block font-semibold">Expiry *</label>
                              <input
                                name="expiry_date"
                                type="date"
                                required
                                defaultValue={sixMonthsIso}
                                className="h-8 rounded-lg border border-frf-forest/20 px-2"
                              />
                            </div>
                            <div>
                              <label className="mb-0.5 block font-semibold">Stock Qty *</label>
                              <input
                                name="on_hand"
                                type="number"
                                min={0}
                                required
                                defaultValue={20}
                                className="h-8 w-20 rounded-lg border border-frf-forest/20 px-2"
                              />
                            </div>
                            <button
                              type="submit"
                              className="h-8 rounded-full bg-frf-forest px-3.5 font-semibold text-frf-cream hover:bg-frf-terracotta"
                            >
                              Add Batch
                            </button>
                          </form>
                        </details>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
