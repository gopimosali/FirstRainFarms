import { asc, eq, sql } from 'drizzle-orm';
import { ArrowRight, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  EmptyState,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatFulfillmentMode } from '@/lib/shipping/fulfillment-labels';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { getTodayIstIso } from '@/lib/time/ist';
import { isVendorFssaiCompliant } from '@/lib/vendors/fssai';

export const dynamic = 'force-dynamic';

export default async function AdminVendorsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  await requirePermission('vendors:manage');
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().toLowerCase();
  const statusFilter = sp.status ?? '';

  const db = getDb();
  const todayIst = getTodayIstIso();

  const [vendors, productCounts] = await Promise.all([
    db
      .select({
        vendor: schema.vendors,
        balancePaise: sql<number>`COALESCE(SUM(${schema.vendorLedgerEntries.amountPaise}), 0)::bigint`,
      })
      .from(schema.vendors)
      .leftJoin(schema.vendorLedgerEntries, eq(schema.vendorLedgerEntries.vendorId, schema.vendors.id))
      .groupBy(schema.vendors.id)
      .orderBy(asc(schema.vendors.businessName)),
    db
      .select({
        vendorId: schema.products.vendorId,
        cnt: sql<number>`count(*)::int`,
      })
      .from(schema.products)
      .groupBy(schema.products.vendorId),
  ]);

  const prodCountMap = new Map(productCounts.map((p) => [p.vendorId, p.cnt]));

  const filtered = vendors.filter(({ vendor }) => {
    if (statusFilter && vendor.status !== statusFilter) return false;
    if (q) {
      const hay = `${vendor.businessName} ${vendor.village} ${vendor.state} ${vendor.contactEmail} ${vendor.fssaiLicenseNo}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        title="Village Producers & Vendors"
        description="Onboard verified village farmers under the First Rain Farms brand (Seller of Record), track FSSAI auto-gating, configure commissions, and settle ledger payables."
        actions={
          <Link
            href="/admin/vendors/create"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            <Plus className="h-4 w-4" />
            Register Vendor
          </Link>
        }
      />

      <form
        method="GET"
        action="/admin/vendors"
        className="grid gap-2.5 rounded-xl border border-frf-forest/12 bg-white p-3 sm:grid-cols-4"
      >
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-frf-forest/45" />
          <input
            type="search"
            name="q"
            defaultValue={sp.q ?? ''}
            placeholder="Search business name, village, FSSAI, email..."
            className="h-9 w-full rounded-lg border border-frf-forest/18 bg-white pl-8 pr-3 text-xs"
          />
        </div>
        <select
          name="status"
          defaultValue={statusFilter}
          className="h-9 rounded-lg border border-frf-forest/18 bg-white px-2.5 text-xs"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="ARCHIVED">Archived</option>
        </select>
        <button
          type="submit"
          className="h-9 rounded-lg bg-frf-forest px-3 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
        >
          Filter
        </button>
      </form>

      {filtered.length === 0 ? (
        <EmptyState
          title="No vendors match your filters"
          description="Register a new village producer to start assigning farm products and tracking ledger payouts."
          actionHref="/admin/vendors/create"
          actionLabel="Register Vendor"
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Producer</th>
                <th className="px-4 py-2.5">Village / GST State</th>
                <th className="px-4 py-2.5">Commission &amp; Mode</th>
                <th className="px-4 py-2.5">FSSAI Expiry</th>
                <th className="px-4 py-2.5 text-right">Products</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Ledger Payable</th>
                <th className="px-4 py-2.5 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {filtered.map(({ vendor, balancePaise }) => {
                const expired = !isVendorFssaiCompliant(vendor, todayIst);
                return (
                  <tr key={vendor.id} className="hover:bg-frf-cream/30">
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/vendors/${vendor.id}`}
                        className="font-semibold text-frf-forest hover:text-frf-terracotta hover:underline"
                      >
                        {vendor.businessName}
                      </Link>
                      <p className="text-[11px] text-frf-forest/60">
                        {vendor.contactName} · {vendor.contactEmail}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {vendor.village}, {vendor.state} ({vendor.stateCode})
                    </td>
                    <td className="px-4 py-3 text-[11px]">
                      <span className="font-mono">{(vendor.commissionBps / 100).toFixed(1)}%</span> ·{' '}
                      {formatFulfillmentMode(vendor.fulfillmentMode)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <span className={expired ? 'font-bold text-rose-700' : 'text-frf-forest'}>
                        {vendor.fssaiExempt ? 'Exempt' : (vendor.fssaiExpiresAt ?? '—')}
                      </span>
                      {expired && (
                        <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold text-rose-800">
                          GATED
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">
                      {prodCountMap.get(vendor.id) ?? 0}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={vendor.status} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-frf-forest">
                      {formatInrFromPaise(Number(balancePaise ?? 0))}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/vendors/${vendor.id}`}
                        className="inline-flex items-center gap-1 rounded-md bg-frf-forest px-2.5 py-1 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                      >
                        Profile
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </td>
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
