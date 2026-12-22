import { desc, eq, sql } from 'drizzle-orm';
import { Download } from 'lucide-react';
import Link from 'next/link';
import {
  ConsolePageHeader,
  MetricCard,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function AdminReportsPage() {
  await requirePermission('reports:view');
  const db = getDb();

  const [[summary], hsnRows, vendorPerf, topProducts] = await Promise.all([
    db
      .select({
        totalOrders: sql<number>`count(*)::int`,
        paidOrders: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED') THEN 1 ELSE 0 END), 0)::int`,
        grossPaise: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED','REFUNDED') THEN ${schema.orders.grandTotalPaise} ELSE 0 END), 0)::bigint`,
        refundedPaise: sql<number>`COALESCE(SUM(${schema.orders.refundedTotalPaise}), 0)::bigint`,
        gstPaise: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED') THEN ${schema.orders.taxTotalPaise} ELSE 0 END), 0)::bigint`,
        exportPaise: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.isExport} AND ${schema.orders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED') THEN ${schema.orders.grandTotalPaise} ELSE 0 END), 0)::bigint`,
      })
      .from(schema.orders),
    db
      .select({
        hsnCode: schema.orderItems.hsnCode,
        gstRateBps: schema.orderItems.gstRateBps,
        units: sql<number>`COALESCE(SUM(${schema.orderItems.quantity}), 0)::int`,
        taxablePaise: sql<number>`COALESCE(SUM(${schema.orderItems.taxableValuePaise}), 0)::bigint`,
        cgstPaise: sql<number>`COALESCE(SUM(${schema.orderItems.cgstPaise}), 0)::bigint`,
        sgstPaise: sql<number>`COALESCE(SUM(${schema.orderItems.sgstPaise}), 0)::bigint`,
        igstPaise: sql<number>`COALESCE(SUM(${schema.orderItems.igstPaise}), 0)::bigint`,
      })
      .from(schema.orderItems)
      .innerJoin(schema.orders, eq(schema.orderItems.orderId, schema.orders.id))
      .where(sql`${schema.orders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED')`)
      .groupBy(schema.orderItems.hsnCode, schema.orderItems.gstRateBps)
      .orderBy(desc(sql`SUM(${schema.orderItems.taxableValuePaise})`)),
    db
      .select({
        vendorId: schema.vendors.id,
        businessName: schema.vendors.businessName,
        village: schema.vendors.village,
        subOrders: sql<number>`count(${schema.vendorOrders.id})::int`,
        grossPaise: sql<number>`COALESCE(SUM(${schema.vendorOrders.subtotalPaise}), 0)::bigint`,
        commissionPaise: sql<number>`COALESCE(SUM(${schema.vendorOrders.commissionPaise}), 0)::bigint`,
        netPayablePaise: sql<number>`COALESCE(SUM(${schema.vendorOrders.netPayablePaise}), 0)::bigint`,
      })
      .from(schema.vendors)
      .leftJoin(
        schema.vendorOrders,
        sql`${schema.vendorOrders.vendorId} = ${schema.vendors.id} AND ${schema.vendorOrders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED')`,
      )
      .groupBy(schema.vendors.id)
      .orderBy(desc(sql`COALESCE(SUM(${schema.vendorOrders.subtotalPaise}), 0)`)),
    db
      .select({
        productId: schema.orderItems.productId,
        title: schema.orderItems.productTitleSnapshot,
        units: sql<number>`COALESCE(SUM(${schema.orderItems.quantity}), 0)::int`,
        revenuePaise: sql<number>`COALESCE(SUM(${schema.orderItems.lineTotalPaise}), 0)::bigint`,
      })
      .from(schema.orderItems)
      .innerJoin(schema.orders, eq(schema.orderItems.orderId, schema.orders.id))
      .where(sql`${schema.orders.paymentStatus} IN ('PAID','PARTIALLY_REFUNDED')`)
      .groupBy(schema.orderItems.productId, schema.orderItems.productTitleSnapshot)
      .orderBy(desc(sql`SUM(${schema.orderItems.lineTotalPaise})`))
      .limit(10),
  ]);

  const gross = Number(summary?.grossPaise ?? 0);
  const refunded = Number(summary?.refundedPaise ?? 0);
  const net = Math.max(0, gross - refunded);
  const paidOrders = summary?.paidOrders ?? 0;
  const aovPaise = paidOrders > 0 ? Math.round(gross / paidOrders) : 0;

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Reports, Business Intelligence & GST Packs"
        description="Live revenue, average order value, GST HSN summary (CGST/SGST/IGST), vendor performance, and accountant-ready CSV exports."
        actions={
          <>
            <a
              href="/api/admin/reports/export?type=orders"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
            >
              <Download className="h-3.5 w-3.5" />
              Orders CSV
            </a>
            <a
              href="/api/admin/reports/export?type=gst"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
            >
              <Download className="h-3.5 w-3.5" />
              GST HSN Pack CSV
            </a>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <MetricCard
          label="Gross Paid Revenue"
          value={formatInrFromPaise(gross)}
          subtext={`${paidOrders} paid of ${summary?.totalOrders ?? 0} total`}
          tone="success"
        />
        <MetricCard
          label="Net Revenue"
          value={formatInrFromPaise(net)}
          subtext={`Refunds: ${formatInrFromPaise(refunded)}`}
        />
        <MetricCard label="Average Order Value" value={formatInrFromPaise(aovPaise)} subtext="Paid orders" />
        <MetricCard
          label="Total GST Liability"
          value={formatInrFromPaise(Number(summary?.gstPaise ?? 0))}
          subtext="Domestic CGST+SGST+IGST"
        />
        <MetricCard
          label="Zero-Rated Export GMV"
          value={formatInrFromPaise(Number(summary?.exportPaise ?? 0))}
          subtext="0% GST under LUT"
        />
      </div>

      {/* GST HSN Summary */}
      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            Statutory GST HSN Summary (GSTR-1 Table 12 Ready)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">HSN Code</th>
                <th className="px-4 py-2.5 text-right">GST Rate</th>
                <th className="px-4 py-2.5 text-right">Units</th>
                <th className="px-4 py-2.5 text-right">Taxable Value</th>
                <th className="px-4 py-2.5 text-right">CGST</th>
                <th className="px-4 py-2.5 text-right">SGST</th>
                <th className="px-4 py-2.5 text-right">IGST</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {hsnRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-frf-forest/60">
                    GST HSN breakdown will populate automatically as paid orders are confirmed.
                  </td>
                </tr>
              ) : (
                hsnRows.map((h) => (
                  <tr key={`${h.hsnCode}-${h.gstRateBps}`}>
                    <td className="px-4 py-2.5 font-mono font-bold text-frf-forest">{h.hsnCode}</td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {(h.gstRateBps / 100).toFixed(0)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{h.units}</td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {formatInrFromPaise(Number(h.taxablePaise))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {formatInrFromPaise(Number(h.cgstPaise))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {formatInrFromPaise(Number(h.sgstPaise))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {formatInrFromPaise(Number(h.igstPaise))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        {/* Vendor Performance */}
        <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <div className="border-b border-frf-forest/10 px-4 py-3">
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Vendor Sales &amp; Commission Performance
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
                <tr>
                  <th className="px-4 py-2">Producer</th>
                  <th className="px-4 py-2 text-right">Orders</th>
                  <th className="px-4 py-2 text-right">Gross</th>
                  <th className="px-4 py-2 text-right">Commission</th>
                  <th className="px-4 py-2 text-right">Net Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-frf-forest/8">
                {vendorPerf.map((v) => (
                  <tr key={v.vendorId}>
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/admin/vendors/${v.vendorId}`}
                        className="font-semibold text-frf-forest hover:text-frf-terracotta hover:underline"
                      >
                        {v.businessName}
                      </Link>
                      <span className="block text-[10px] text-frf-forest/55">{v.village}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{v.subOrders}</td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {formatInrFromPaise(Number(v.grossPaise))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {formatInrFromPaise(Number(v.commissionPaise))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-frf-forest">
                      {formatInrFromPaise(Number(v.netPayablePaise))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Top Products */}
        <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          <div className="border-b border-frf-forest/10 px-4 py-3">
            <h2 className="font-heading text-sm font-bold text-frf-forest">
              Top-Performing Products
            </h2>
          </div>
          <div className="divide-y divide-frf-forest/8 text-xs">
            {topProducts.length === 0 ? (
              <p className="px-4 py-8 text-center text-frf-forest/60">No paid product sales yet.</p>
            ) : (
              topProducts.map((p) => (
                <Link
                  key={p.productId}
                  href={`/admin/products/${p.productId}`}
                  className="flex items-center justify-between px-4 py-2.5 hover:bg-frf-cream/35"
                >
                  <div>
                    <p className="font-semibold text-frf-forest">{p.title}</p>
                    <p className="text-[11px] text-frf-forest/60">{p.units} units sold</p>
                  </div>
                  <span className="font-mono font-bold text-frf-forest">
                    {formatInrFromPaise(Number(p.revenuePaise))}
                  </span>
                </Link>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
