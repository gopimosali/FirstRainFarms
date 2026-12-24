import { desc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  recordVendorPayoutAction,
  updateVendorAction,
} from '@/app/(admin)/admin/vendor-actions';
import {
  ConsolePageHeader,
  MetricCard,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { FULFILLMENT_MODE_OPTIONS } from '@/lib/shipping/fulfillment-labels';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function AdminVendorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePermission('vendors:manage');
  const canExecutePayouts = session.permissions.has('payouts:execute');

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = getDb();
  const [[vendor], products, vendorOrders, ledgerEntries, [bal]] = await Promise.all([
    db.select().from(schema.vendors).where(eq(schema.vendors.id, id)).limit(1),
    db
      .select()
      .from(schema.products)
      .where(eq(schema.products.vendorId, id))
      .orderBy(desc(schema.products.createdAt)),
    db
      .select()
      .from(schema.vendorOrders)
      .where(eq(schema.vendorOrders.vendorId, id))
      .orderBy(desc(schema.vendorOrders.createdAt))
      .limit(20),
    db
      .select()
      .from(schema.vendorLedgerEntries)
      .where(eq(schema.vendorLedgerEntries.vendorId, id))
      .orderBy(desc(schema.vendorLedgerEntries.createdAt))
      .limit(30),
    db
      .select({
        balancePaise: sql<number>`COALESCE(SUM(${schema.vendorLedgerEntries.amountPaise}), 0)::bigint`,
      })
      .from(schema.vendorLedgerEntries)
      .where(eq(schema.vendorLedgerEntries.vendorId, id)),
  ]);

  if (!vendor) notFound();

  const balancePaise = Number(bal?.balancePaise ?? 0);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title={vendor.businessName}
        description={`${vendor.village}, ${vendor.district}, ${vendor.state} (${vendor.stateCode}) · ${vendor.contactName} · ${vendor.contactEmail}`}
        backHref="/admin/vendors"
        backLabel="Back to Vendors"
        actions={
          <>
            <StatusBadge status={vendor.status} />
            <Link
              href={`/admin/staff/invite?vendor=${vendor.id}`}
              className="inline-flex h-9 items-center rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
            >
              Invite Vendor User
            </Link>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Ledger Payable Balance"
          value={formatInrFromPaise(balancePaise)}
          subtext="Verified earnings minus payouts"
          tone="success"
        />
        <MetricCard
          label="Commission Rate"
          value={`${(vendor.commissionBps / 100).toFixed(1)}%`}
          subtext={`${vendor.commissionBps} bps · ${vendor.taxModel}`}
        />
        <MetricCard
          label="Assigned Products"
          value={products.length}
          subtext="Click below to inspect SKUs"
        />
        <MetricCard
          label="Sub-Orders Fulfilled"
          value={vendorOrders.length}
          subtext="Total sub-orders assigned to this producer"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {/* Edit Vendor Settings, FSSAI & Commission */}
        <form
          action={updateVendorAction}
          className="space-y-4 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs"
        >
          <input type="hidden" name="vendor_id" value={vendor.id} />
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            Status, Packing &amp; Commission Settings
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">Account Status</label>
              <select
                name="status"
                defaultValue={vendor.status}
                className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
              >
                <option value="PENDING_APPROVAL">Pending Approval</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-frf-forest">
                Who Packs &amp; Ships Orders?
              </label>
              <select
                name="fulfillment_mode"
                defaultValue={vendor.fulfillmentMode}
                className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
              >
                {FULFILLMENT_MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <details
                open={Boolean(vendor.fssaiLicenseNo)}
                className="rounded-xl border border-frf-forest/12 bg-frf-cream/40 px-4 py-3"
              >
                <summary className="cursor-pointer font-semibold text-frf-forest">
                  Optional: Producer’s Own FSSAI License —{' '}
                  <span className="font-normal text-frf-forest/70">
                    {vendor.fssaiLicenseNo
                      ? `Exp. ${vendor.fssaiExpiresAt ?? 'not set'}`
                      : 'Covered under First Rain Farms FSSAI'}
                  </span>
                </summary>
                <p className="mt-1 text-[11px] text-frf-forest/65">
                  First Rain Farms holds the platform FSSAI license in Store Settings. Only fill
                  this in if this supplier is a licensed mill or FPO.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold text-frf-forest">
                      Producer FSSAI License #
                    </label>
                    <input
                      name="fssai_license_no"
                      defaultValue={vendor.fssaiLicenseNo ?? ''}
                      placeholder="Optional"
                      className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-3 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-frf-forest">
                      Producer FSSAI Expiry Date
                    </label>
                    <input
                      name="fssai_expires_at"
                      type="date"
                      defaultValue={vendor.fssaiExpiresAt ?? ''}
                      className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-3"
                    />
                  </div>
                </div>
              </details>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-frf-forest">
                Commission (basis points, e.g. 1500 = 15%)
              </label>
              <input
                name="commission_bps"
                type="number"
                min={0}
                max={5000}
                defaultValue={vendor.commissionBps}
                className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-frf-forest">Origin Story</label>
              <textarea
                name="origin_story_md"
                rows={3}
                defaultValue={vendor.originStoryMd ?? ''}
                className="w-full rounded-lg border border-frf-forest/20 p-2.5"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="h-9 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              Update Vendor Profile
            </button>
          </div>
        </form>

        {/* Record UTR Payout Settlement */}
        <div className="space-y-5">
          {canExecutePayouts && (
            <form
              action={recordVendorPayoutAction}
              className="space-y-3 rounded-xl border border-frf-forest/12 bg-white p-5 text-xs shadow-2xs"
            >
              <input type="hidden" name="vendor_id" value={vendor.id} />
              <h2 className="font-heading text-sm font-bold text-frf-forest">
                Record Vendor Payout
              </h2>
              <p className="text-frf-forest/65">
                Log a bank or UPI transfer you sent to this vendor. This safely updates their
                balance and saves a payout receipt.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">Amount (₹) *</label>
                  <input
                    name="amount_rupees"
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    defaultValue={balancePaise > 0 ? (balancePaise / 100).toFixed(2) : ''}
                    className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">Bank / UPI Reference Number *</label>
                  <input
                    name="utr_reference"
                    required
                    placeholder="e.g. HDFC2612123456"
                    className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold text-frf-forest">Note</label>
                  <input
                    name="note"
                    placeholder="Weekly settlement batch"
                    className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={balancePaise <= 0}
                  className="h-9 rounded-lg bg-frf-terracotta px-4 text-xs font-semibold text-white hover:bg-frf-forest disabled:opacity-40"
                >
                  Record Settled Payout
                </button>
              </div>
            </form>
          )}

          {/* Vendor Products */}
          <section className="rounded-xl border border-frf-forest/12 bg-white p-4 shadow-2xs">
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Vendor Products ({products.length})
            </h2>
            <div className="mt-2 divide-y divide-frf-forest/8 text-xs">
              {products.length === 0 ? (
                <p className="py-4 text-frf-forest/60">No products linked to this producer yet.</p>
              ) : (
                products.map((p) => (
                  <Link
                    key={p.id}
                    href={`/admin/products/${p.id}`}
                    className="flex items-center justify-between py-2 hover:text-frf-terracotta"
                  >
                    <span className="font-semibold text-frf-forest">{p.title}</span>
                    <StatusBadge status={p.approvalStatus} />
                  </Link>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Ledger Entries */}
      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            Append-Only Vendor Ledger Statement ({ledgerEntries.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Entry Type</th>
                <th className="px-4 py-2.5">Note</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {ledgerEntries.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-frf-forest/60">
                    No ledger entries posted yet.
                  </td>
                </tr>
              ) : (
                ledgerEntries.map((le) => (
                  <tr key={le.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {le.createdAt.toISOString().slice(0, 10)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] font-semibold">
                      {le.entryType}
                    </td>
                    <td className="px-4 py-2.5 text-frf-forest/75">{le.note ?? '—'}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-bold ${
                        le.amountPaise >= 0 ? 'text-emerald-800' : 'text-rose-700'
                      }`}
                    >
                      {le.amountPaise >= 0 ? '+' : ''}
                      {formatInrFromPaise(le.amountPaise)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
