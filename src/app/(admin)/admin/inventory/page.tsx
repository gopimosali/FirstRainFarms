import { asc, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { adjustBatchStockAction } from '@/app/(admin)/admin/actions';
import {
  ConsolePageHeader,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requireAnyPermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { addDaysIso, getTodayIstIso } from '@/lib/time/ist';

export const dynamic = 'force-dynamic';

export default async function AdminInventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const session = await requireAnyPermission(['products:read', 'inventory:adjust']);
  const canAdjust = session.permissions.has('inventory:adjust');
  const sp = await searchParams;
  const view = sp.view === 'low_stock' || sp.view === 'expiring' ? sp.view : 'all';

  const db = getDb();
  const todayIso = getTodayIstIso();
  const warnIso = addDaysIso(todayIso, 30);

  const [batches, movements] = await Promise.all([
    db
      .select({
        batch: schema.productBatches,
        variant: schema.productVariants,
        product: schema.products,
      })
      .from(schema.productBatches)
      .innerJoin(schema.productVariants, eq(schema.productBatches.variantId, schema.productVariants.id))
      .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
      .orderBy(asc(schema.productBatches.expiryDate)),
    db
      .select({
        movement: schema.inventoryMovements,
        batchCode: schema.productBatches.batchCode,
      })
      .from(schema.inventoryMovements)
      .innerJoin(schema.productBatches, eq(schema.inventoryMovements.batchId, schema.productBatches.id))
      .orderBy(desc(schema.inventoryMovements.createdAt))
      .limit(25),
  ]);

  const filtered = batches.filter(({ batch }) => {
    const avail = Math.max(0, batch.onHand - batch.reserved);
    if (view === 'low_stock') return batch.status === 'ACTIVE' && avail <= 10;
    if (view === 'expiring') return batch.status === 'ACTIVE' && batch.expiryDate <= warnIso;
    return true;
  });

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Stock & Harvest Batches"
        description="Track stock by harvest batch and expiry date. Older batches are automatically packed first so food stays fresh and nothing expires on the shelf."
      />

      <div className="flex flex-wrap gap-1.5">
        {[
          { key: 'all', label: `All Batches (${batches.length})` },
          {
            key: 'low_stock',
            label: `Low Stock ≤10 (${batches.filter(({ batch }) => batch.status === 'ACTIVE' && batch.onHand - batch.reserved <= 10).length})`,
          },
          {
            key: 'expiring',
            label: `Expiring ≤30d (${batches.filter(({ batch }) => batch.status === 'ACTIVE' && batch.expiryDate <= warnIso).length})`,
          },
        ].map((t) => (
          <Link
            key={t.key}
            href={t.key === 'all' ? '/admin/inventory' : `/admin/inventory?view=${t.key}`}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              view === t.key
                ? 'bg-frf-forest text-frf-cream'
                : 'border border-frf-forest/15 bg-white text-frf-forest hover:bg-frf-cream'
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <section className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
            <tr>
              <th className="px-4 py-2.5">Batch Code</th>
              <th className="px-4 py-2.5">Product &amp; SKU</th>
              <th className="px-4 py-2.5">Harvest → Expiry</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">On Hand / Reserved / Avail</th>
              {canAdjust && <th className="px-4 py-2.5 text-right">Atomic Adjust</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-frf-forest/8">
            {filtered.map(({ batch, variant, product }) => {
              const avail = Math.max(0, batch.onHand - batch.reserved);
              return (
                <tr key={batch.id} className="hover:bg-frf-cream/30">
                  <td className="px-4 py-2.5 font-mono font-bold text-frf-forest">
                    {batch.batchCode}
                  </td>
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/admin/products/${product.id}`}
                      className="font-semibold text-frf-forest hover:text-frf-terracotta hover:underline"
                    >
                      {product.title}
                    </Link>
                    <span className="block text-[11px] text-frf-forest/60">
                      {variant.label} · <span className="font-mono">{variant.sku}</span>
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px]">
                    {batch.harvestDate} →{' '}
                    <span className={batch.expiryDate <= warnIso ? 'font-bold text-rose-700' : ''}>
                      {batch.expiryDate}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={batch.status} />
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {batch.onHand} / {batch.reserved} /{' '}
                    <strong className={avail <= 10 ? 'text-rose-700' : 'text-frf-forest'}>
                      {avail}
                    </strong>
                  </td>
                  {canAdjust && (
                    <td className="px-4 py-2.5 text-right">
                      <form
                        action={adjustBatchStockAction}
                        className="inline-flex items-center justify-end gap-1.5"
                      >
                        <input type="hidden" name="batch_id" value={batch.id} />
                        <input
                          name="delta"
                          type="number"
                          required
                          placeholder="+10 / -2"
                          className="h-7 w-20 rounded-md border border-frf-forest/20 px-2 font-mono text-[11px]"
                        />
                        <input
                          name="note"
                          type="text"
                          placeholder="Note"
                          className="h-7 w-28 rounded-md border border-frf-forest/20 px-2 text-[11px]"
                        />
                        <button
                          type="submit"
                          className="h-7 rounded-md bg-frf-forest px-2.5 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                        >
                          Apply
                        </button>
                      </form>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* Append-Only Inventory Movements Trail */}
      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            Recent Append-Only Inventory Movements ({movements.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2">Time (UTC)</th>
                <th className="px-4 py-2">Batch</th>
                <th className="px-4 py-2">Reason</th>
                <th className="px-4 py-2 text-right">Δ On Hand</th>
                <th className="px-4 py-2 text-right">Δ Reserved</th>
                <th className="px-4 py-2">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {movements.map(({ movement, batchCode }) => (
                <tr key={movement.id}>
                  <td className="px-4 py-2 font-mono text-[11px]">
                    {movement.createdAt.toISOString().replace('T', ' ').slice(0, 16)}
                  </td>
                  <td className="px-4 py-2 font-mono font-semibold text-frf-forest">{batchCode}</td>
                  <td className="px-4 py-2 font-mono text-[11px]">{movement.reasonCode}</td>
                  <td className="px-4 py-2 text-right font-mono font-bold">
                    {movement.deltaOnHand > 0 ? `+${movement.deltaOnHand}` : movement.deltaOnHand}
                  </td>
                  <td className="px-4 py-2 text-right font-mono">
                    {movement.deltaReserved > 0
                      ? `+${movement.deltaReserved}`
                      : movement.deltaReserved}
                  </td>
                  <td className="px-4 py-2 text-frf-forest/70">{movement.note ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
