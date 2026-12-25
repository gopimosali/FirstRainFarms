import { desc, eq } from 'drizzle-orm';
import { FileText } from 'lucide-react';
import Link from 'next/link';
import { DynamicUpiQrGenerator } from '@/components/admin/DynamicUpiQrGenerator';
import {
  ConsolePageHeader,
  MetricCard,
  StatusBadge,
} from '@/components/console/ConsolePrimitives';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';
import { getPaymentSupportSettingsUncached } from '@/lib/settings/storefront-settings';
import { formatInrFromPaise } from '@/lib/tax/gst';

export const dynamic = 'force-dynamic';

export default async function AdminPaymentsPage() {
  const session = await requirePermission('payments:verify');
  const canManageSettings = session.permissions.has('settings:manage');
  const db = getDb();

  const [invoices, refunds, paymentSettings] = await Promise.all([
    db
      .select({
        invoice: schema.invoicesAndCreditNotes,
        orderNumber: schema.orders.orderNumber,
        customerName: schema.orders.customerName,
        paymentMethod: schema.orders.paymentMethod,
        paymentRef: schema.orders.razorpayPaymentId,
      })
      .from(schema.invoicesAndCreditNotes)
      .innerJoin(schema.orders, eq(schema.invoicesAndCreditNotes.orderId, schema.orders.id))
      .orderBy(desc(schema.invoicesAndCreditNotes.issuedAt))
      .limit(100),
    db
      .select({
        refund: schema.refunds,
        orderNumber: schema.orders.orderNumber,
      })
      .from(schema.refunds)
      .innerJoin(schema.orders, eq(schema.refunds.orderId, schema.orders.id))
      .orderBy(desc(schema.refunds.createdAt))
      .limit(50),
    getPaymentSupportSettingsUncached(),
  ]);

  const totalInvoicedPaise = invoices
    .filter((i) => i.invoice.documentType !== 'CREDIT_NOTE')
    .reduce((sum, i) => sum + i.invoice.grandTotalPaise, 0);
  const totalGstPaise = invoices
    .filter((i) => i.invoice.documentType !== 'CREDIT_NOTE')
    .reduce(
      (sum, i) =>
        sum +
        i.invoice.cgstTotalPaise +
        i.invoice.sgstTotalPaise +
        i.invoice.igstTotalPaise,
      0,
    );
  const totalRefundedPaise = refunds
    .filter((r) => r.refund.status === 'PROCESSED')
    .reduce((sum, r) => sum + r.refund.razorpayAmountPaise + r.refund.walletAmountPaise, 0);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Payments, Statutory Invoices & Refunds"
        description="All customer GST and export invoices, payment references, and refund records in one place."
        actions={
          <Link
            href="/api/admin/reports/export?type=gst"
            className="inline-flex h-9 items-center rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta"
          >
            Download GST HSN CSV
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <MetricCard
          label="Invoiced Revenue"
          value={formatInrFromPaise(totalInvoicedPaise)}
          subtext={`${invoices.length} statutory documents`}
          tone="success"
        />
        <MetricCard
          label="GST Collected (CGST+SGST+IGST)"
          value={formatInrFromPaise(totalGstPaise)}
          subtext="International orders (0% GST)"
        />
        <MetricCard
          label="Processed Refunds"
          value={formatInrFromPaise(totalRefundedPaise)}
          subtext={`${refunds.length} refund records`}
        />
      </div>

      {/* Dynamic UPI QR Code Generator with Custom Amount */}
      <DynamicUpiQrGenerator
        configuredUpiId={paymentSettings.upi_id}
        configuredPayeeName={paymentSettings.upi_payee_name}
        showSettingsLink={canManageSettings}
      />

      {/* Statutory Invoices Table */}
      <section className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
        <div className="border-b border-frf-forest/10 px-4 py-3">
          <h2 className="font-heading text-sm font-bold text-frf-forest">
            Statutory Tax Invoices, Export Invoices &amp; Credit Notes
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-frf-forest/10 bg-frf-cream/55 text-[11px] font-semibold uppercase text-frf-forest/65">
              <tr>
                <th className="px-4 py-2.5">Document #</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Order / Customer</th>
                <th className="px-4 py-2.5">Payment Ref</th>
                <th className="px-4 py-2.5 text-right">Taxable</th>
                <th className="px-4 py-2.5 text-right">GST</th>
                <th className="px-4 py-2.5 text-right">Grand Total</th>
                <th className="px-4 py-2.5 text-right">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-frf-forest/8">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-frf-forest/60">
                    Invoices are issued automatically the moment an order payment is confirmed.
                  </td>
                </tr>
              ) : (
                invoices.map(({ invoice, orderNumber, customerName, paymentMethod, paymentRef }) => (
                  <tr key={invoice.id} className="hover:bg-frf-cream/30">
                    <td className="px-4 py-2.5 font-mono font-bold text-frf-forest">
                      {invoice.documentNumber}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={invoice.documentType === 'CREDIT_NOTE' ? 'REFUNDED' : 'APPROVED'} label={invoice.documentType.replace(/_/g, ' ')} />
                    </td>
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/admin/orders/${invoice.orderId}`}
                        className="font-mono font-semibold text-frf-forest hover:text-frf-terracotta hover:underline"
                      >
                        {orderNumber}
                      </Link>
                      <span className="block text-[11px] text-frf-forest/60">{customerName}</span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-frf-forest/70">
                      {paymentRef ?? paymentMethod ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {formatInrFromPaise(invoice.taxableTotalPaise)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {formatInrFromPaise(
                        invoice.cgstTotalPaise + invoice.sgstTotalPaise + invoice.igstTotalPaise,
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-frf-forest">
                      {formatInrFromPaise(invoice.grandTotalPaise)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <a
                        href={`/api/admin/orders/${invoice.orderId}/invoice`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-frf-forest/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                      >
                        <FileText className="h-3 w-3" />
                        Print
                      </a>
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
