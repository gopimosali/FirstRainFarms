import {
  escapeHtml,
  FRF_MAIL_COLORS,
  FRF_MAIL_FONTS,
  renderEmailLayout,
  renderMailPanel,
  renderMailTable,
} from '@/lib/email/layout';
import {
  calculateShippingGstBreakdown,
  type ShippingGstBreakdown,
} from '@/lib/tax/gst';

export const SHIPPING_SAC_CODE = '996812';

export interface StatutoryInvoiceItem {
  title: string;
  variant: string;
  sku: string;
  batchCode: string | null;
  hsnCode: string;
  quantity: number;
  unitPricePaise?: number;
  discountPaise?: number;
  taxableValuePaise: number;
  gstRateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
}

export interface StatutoryInvoiceData {
  documentType: 'TAX_INVOICE' | 'EXPORT_INVOICE' | 'CREDIT_NOTE';
  documentNumber: string;
  issuedAtIso: string;
  orderNumber: string;
  customerName: string;
  customerAddress: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  destinationCountryCode: string;
  placeOfSupplyState: string;
  placeOfSupplyStateCode: string | null;
  originState?: string;
  originStateCode?: string;
  iecCode: string | null;
  lutNumber: string | null;
  sellerLegalName?: string;
  sellerFssaiLicenseNo?: string | null;
  supportEmail?: string | null;
  whatsappNumber?: string | null;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  paymentStatus?: string | null;
  items: StatutoryInvoiceItem[];
  subtotalPaise?: number;
  discountPaise?: number;
  couponCode?: string | null;
  shippingFeePaise?: number;
  shippingGstRateBps?: number;
  shippingTaxPaise?: number;
  shippingLabel?: string | null;
  walletUsedPaise?: number;
  taxableTotalPaise: number;
  cgstTotalPaise: number;
  sgstTotalPaise: number;
  igstTotalPaise: number;
  grandTotalPaise: number;
}

export interface RenderInvoiceOptions {
  /** Injects a clean non-printed top toolbar with a 1-click Print / Save PDF button. */
  includePrintBar?: boolean;
}

/**
 * Builds a complete `StatutoryInvoiceData` payload from persisted order, invoice, and
 * order_items snapshot rows (plus optional platform compliance & support settings).
 */
export function buildStatutoryInvoiceDataFromRecords(input: {
  order: {
    orderNumber: string;
    customerName: string;
    customerPhoneE164?: string | null;
    customerEmail?: string | null;
    shippingAddressJson: unknown;
    attributionJson?: unknown;
    subtotalPaise: number;
    discountPaise: number;
    couponCodeSnapshot?: string | null;
    shippingFeePaise: number;
    shippingGstRateBps: number;
    shippingTaxPaise: number;
    walletUsedPaise: number;
    paymentMethod?: string | null;
    razorpayPaymentId?: string | null;
    paymentStatus?: string | null;
  };
  invoice: {
    documentType: string;
    documentNumber: string;
    issuedAt: Date | string;
    destinationCountryCode: string;
    placeOfSupplyState: string;
    placeOfSupplyStateCode: string | null;
    originState: string;
    originStateCode: string;
    iecCode: string | null;
    lutNumber: string | null;
    taxableTotalPaise: number;
    cgstTotalPaise: number;
    sgstTotalPaise: number;
    igstTotalPaise: number;
    grandTotalPaise: number;
  };
  items: Array<{
    productTitleSnapshot: string;
    variantLabelSnapshot: string;
    skuSnapshot: string;
    batchCodeSnapshot: string | null;
    hsnCode: string;
    quantity: number;
    unitPricePaise?: number;
    discountPaise?: number;
    taxableValuePaise: number;
    gstRateBps: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    lineTotalPaise: number;
  }>;
  platformCompliance?: {
    legal_name?: string;
    fssai_license_no?: string;
  } | null;
  paymentSupport?: {
    support_email?: string;
    whatsapp_number?: string;
  } | null;
}): StatutoryInvoiceData {
  const { order, invoice, items, platformCompliance, paymentSupport } = input;
  const addr = (order.shippingAddressJson ?? {}) as Record<string, string | undefined>;
  const customerAddress = [
    addr.line1,
    addr.line2,
    addr.city,
    addr.state,
    addr.pincode,
    addr.country_code ?? addr.country,
  ]
    .filter(Boolean)
    .join(', ');

  const attr = (order.attributionJson ?? {}) as Record<string, unknown>;
  const shippingLabel =
    typeof attr.shipping_carrier_label === 'string' && attr.shipping_carrier_label.trim()
      ? attr.shipping_carrier_label.trim()
      : typeof attr.shipping_slab_label === 'string' && attr.shipping_slab_label.trim()
        ? attr.shipping_slab_label.trim()
        : null;

  return {
    documentType: invoice.documentType as 'TAX_INVOICE' | 'EXPORT_INVOICE' | 'CREDIT_NOTE',
    documentNumber: invoice.documentNumber,
    issuedAtIso:
      invoice.issuedAt instanceof Date ? invoice.issuedAt.toISOString() : String(invoice.issuedAt),
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    customerAddress,
    customerPhone: order.customerPhoneE164 ?? null,
    customerEmail: order.customerEmail ?? null,
    destinationCountryCode: invoice.destinationCountryCode,
    placeOfSupplyState: invoice.placeOfSupplyState,
    placeOfSupplyStateCode: invoice.placeOfSupplyStateCode,
    originState: invoice.originState,
    originStateCode: invoice.originStateCode,
    iecCode: invoice.iecCode,
    lutNumber: invoice.lutNumber,
    sellerLegalName: platformCompliance?.legal_name || 'First Rain Farms',
    sellerFssaiLicenseNo: platformCompliance?.fssai_license_no || null,
    supportEmail: paymentSupport?.support_email || null,
    whatsappNumber: paymentSupport?.whatsapp_number || null,
    paymentMethod: order.paymentMethod ?? null,
    paymentReference: order.razorpayPaymentId ?? null,
    paymentStatus: order.paymentStatus ?? null,
    items: items.map((item) => ({
      title: item.productTitleSnapshot,
      variant: item.variantLabelSnapshot,
      sku: item.skuSnapshot,
      batchCode: item.batchCodeSnapshot,
      hsnCode: item.hsnCode,
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
      discountPaise: item.discountPaise,
      taxableValuePaise: item.taxableValuePaise,
      gstRateBps: item.gstRateBps,
      cgstPaise: item.cgstPaise,
      sgstPaise: item.sgstPaise,
      igstPaise: item.igstPaise,
      lineTotalPaise: item.lineTotalPaise,
    })),
    subtotalPaise: order.subtotalPaise,
    discountPaise: order.discountPaise,
    couponCode: order.couponCodeSnapshot ?? null,
    shippingFeePaise: order.shippingFeePaise,
    shippingGstRateBps: order.shippingGstRateBps,
    shippingTaxPaise: order.shippingTaxPaise,
    shippingLabel,
    walletUsedPaise: order.walletUsedPaise,
    taxableTotalPaise: invoice.taxableTotalPaise,
    cgstTotalPaise: invoice.cgstTotalPaise,
    sgstTotalPaise: invoice.sgstTotalPaise,
    igstTotalPaise: invoice.igstTotalPaise,
    grandTotalPaise: invoice.grandTotalPaise,
  };
}

function formatInvoiceInr(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

function formatGstRate(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`;
}

function formatInvoiceDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso.slice(0, 10);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(parsed));
}

function formatPaymentMethodLabel(method: string | null | undefined): string {
  if (!method) return 'Prepaid';
  const normalized = method.toUpperCase();
  const map: Record<string, string> = {
    MANUAL_UPI: 'UPI (Verified)',
    MANUAL_BANK: 'Bank Transfer (Verified)',
    WALLET: 'First Rain Wallet',
    UPI: 'UPI',
    CARD: 'Card',
    NETBANKING: 'Netbanking',
  };
  return map[normalized] ?? method;
}

/**
 * Resolves shipping GST breakdown and reconciles statutory totals for both newly issued
 * invoices (which already store shipping in `invoices_and_credit_notes`) and historical
 * invoices issued before shipping was rolled into the stored tax columns.
 */
export function resolveInvoiceShippingAndTotals(doc: StatutoryInvoiceData): {
  shipping: ShippingGstBreakdown;
  taxableTotalPaise: number;
  cgstTotalPaise: number;
  sgstTotalPaise: number;
  igstTotalPaise: number;
} {
  const isCreditNote = doc.documentType === 'CREDIT_NOTE';
  const isExport = doc.documentType === 'EXPORT_INVOICE';
  const shippingFeePaise = isCreditNote ? 0 : Math.max(0, doc.shippingFeePaise ?? 0);
  const shippingGstRateBps = isCreditNote ? 0 : Math.max(0, doc.shippingGstRateBps ?? 0);
  const originState = doc.originStateCode || doc.originState || '37';
  const destinationState = doc.placeOfSupplyStateCode || doc.placeOfSupplyState || '';

  const shipping = calculateShippingGstBreakdown({
    shippingFeePaise,
    shippingGstRateBps,
    shippingTaxPaise: doc.shippingTaxPaise,
    originState,
    destinationState,
    isExport,
  });

  if (isCreditNote || shippingFeePaise === 0) {
    return {
      shipping,
      taxableTotalPaise: doc.taxableTotalPaise,
      cgstTotalPaise: doc.cgstTotalPaise,
      sgstTotalPaise: doc.sgstTotalPaise,
      igstTotalPaise: doc.igstTotalPaise,
    };
  }

  // Reconcile historical invoices created before shipping was included in stored invoice tax totals
  const storedSum =
    doc.taxableTotalPaise + doc.cgstTotalPaise + doc.sgstTotalPaise + doc.igstTotalPaise;
  if (storedSum + shippingFeePaise === doc.grandTotalPaise) {
    return {
      shipping,
      taxableTotalPaise: doc.taxableTotalPaise + shipping.taxableValuePaise,
      cgstTotalPaise: doc.cgstTotalPaise + shipping.cgstPaise,
      sgstTotalPaise: doc.sgstTotalPaise + shipping.sgstPaise,
      igstTotalPaise: doc.igstTotalPaise + shipping.igstPaise,
    };
  }

  return {
    shipping,
    taxableTotalPaise: doc.taxableTotalPaise,
    cgstTotalPaise: doc.cgstTotalPaise,
    sgstTotalPaise: doc.sgstTotalPaise,
    igstTotalPaise: doc.igstTotalPaise,
  };
}

/**
 * Generates an immutable statutory GST Tax Invoice / Zero-Rated LUT Export Invoice / Credit Note HTML
 * purely from historical order + order_items + invoice snapshots (NEVER joins back to live prices).
 *
 * Uses the shared Laravel-style First Rain Farms email & document layout so invoices and emails
 * share one cohesive visual system across browser print, PDF export, and email clients.
 */
export function renderStatutoryInvoiceHtml(
  doc: StatutoryInvoiceData,
  options?: RenderInvoiceOptions,
): string {
  const badgeMap = {
    TAX_INVOICE: 'Tax Invoice',
    EXPORT_INVOICE: 'Zero-Rated Export Invoice',
    CREDIT_NOTE: 'GST Credit Note',
  };
  const subtitleMap = {
    TAX_INVOICE: 'Original for Recipient · Seller of Record',
    EXPORT_INVOICE: 'Supply Meant for Export Under LUT Without Payment of IGST',
    CREDIT_NOTE: 'Statutory GST Adjustment Document',
  };

  const sellerLegalName = doc.sellerLegalName?.trim() || 'First Rain Farms';
  const originState = doc.originState?.trim() || 'Andhra Pradesh';
  const originStateCode = doc.originStateCode?.trim() || '37';
  const isExport = doc.documentType === 'EXPORT_INVOICE';
  const isCreditNote = doc.documentType === 'CREDIT_NOTE';

  const resolved = resolveInvoiceShippingAndTotals(doc);
  const { shipping } = resolved;

  const itemsLineTotalSum = doc.items.reduce((sum, i) => sum + i.lineTotalPaise, 0);
  const discountPaise = Math.max(0, doc.discountPaise ?? 0);
  const itemsSubtotalPaise = doc.subtotalPaise ?? itemsLineTotalSum + discountPaise;
  const walletUsedPaise = Math.max(0, doc.walletUsedPaise ?? 0);
  const showIgst = isExport || resolved.igstTotalPaise > 0;

  // 1. Invoice Header (2-column email-safe table inside the Laravel white card)
  const sellerMetaParts = [
    `Origin State: ${escapeHtml(originState)} (${escapeHtml(originStateCode)})`,
    ...(doc.sellerFssaiLicenseNo ? [`FSSAI: ${escapeHtml(doc.sellerFssaiLicenseNo)}`] : []),
    ...(doc.iecCode ? [`IEC: ${escapeHtml(doc.iecCode)}`] : []),
    ...(doc.lutNumber ? [`LUT: ${escapeHtml(doc.lutNumber)}`] : []),
  ];

  const invoiceHeaderHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;border-bottom:1px solid ${FRF_MAIL_COLORS.border};padding-bottom:18px;">
    <tr>
      <td class="frf-stack-col" style="vertical-align:top;padding:0 16px 18px 0;">
        <span style="display:inline-block;background-color:${FRF_MAIL_COLORS.canvas};color:${FRF_MAIL_COLORS.forest};border:1px solid ${FRF_MAIL_COLORS.border};border-radius:999px;padding:3px 11px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">
          ${escapeHtml(badgeMap[doc.documentType])}
        </span>
        <h1 style="margin:10px 0 4px 0;font-family:${FRF_MAIL_FONTS.heading};font-size:20px;line-height:1.3;font-weight:700;color:${FRF_MAIL_COLORS.forest};">
          ${escapeHtml(sellerLegalName)}
        </h1>
        <p style="margin:0;font-size:12px;color:${FRF_MAIL_COLORS.terracotta};font-weight:600;">
          ${escapeHtml(subtitleMap[doc.documentType])}
        </p>
        <p style="margin:6px 0 0 0;font-size:12px;line-height:1.5;color:${FRF_MAIL_COLORS.mutedText};">
          ${sellerMetaParts.join(' &middot; ')}
        </p>
      </td>
      <td class="frf-stack-col frf-stack-gap" align="right" style="vertical-align:top;text-align:right;padding:0 0 18px 0;white-space:nowrap;">
        <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${FRF_MAIL_COLORS.subtleText};">
          Invoice / Document #
        </p>
        <p style="margin:3px 0 0 0;font-family:${FRF_MAIL_FONTS.mono};font-size:15px;font-weight:700;color:${FRF_MAIL_COLORS.forest};">
          ${escapeHtml(doc.documentNumber)}
        </p>
        <p style="margin:8px 0 0 0;font-size:12px;color:${FRF_MAIL_COLORS.mutedText};">
          Order #: <strong style="font-family:${FRF_MAIL_FONTS.mono};color:${FRF_MAIL_COLORS.forest};">${escapeHtml(doc.orderNumber)}</strong>
        </p>
        <p style="margin:2px 0 0 0;font-size:12px;color:${FRF_MAIL_COLORS.mutedText};">
          Issued: <strong style="color:${FRF_MAIL_COLORS.forest};">${escapeHtml(formatInvoiceDate(doc.issuedAtIso))}</strong>
        </p>
        ${
          doc.paymentMethod || doc.paymentReference
            ? `<p style="margin:2px 0 0 0;font-size:12px;color:${FRF_MAIL_COLORS.mutedText};">
                Payment: <strong style="color:${FRF_MAIL_COLORS.forest};">${escapeHtml(formatPaymentMethodLabel(doc.paymentMethod))}</strong>${doc.paymentReference ? ` &middot; <span style="font-family:${FRF_MAIL_FONTS.mono};font-size:11px;">${escapeHtml(doc.paymentReference)}</span>` : ''}
              </p>`
            : ''
        }
      </td>
    </tr>
  </table>`;

  // 2. Laravel-style Panel: Bill / Ship To + Place of Supply & Shipping Method
  const placeOfSupplyLabel = `${doc.placeOfSupplyState}${doc.placeOfSupplyStateCode ? ` (${doc.placeOfSupplyStateCode})` : ''}`;
  const shippingMethodLabel =
    doc.shippingLabel?.trim() ||
    (isExport ? 'Weekly Consolidated Export' : 'Direct Village & Hub Delivery');

  const billingPanelHtml = renderMailPanel(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
      <tr>
        <td class="frf-stack-col" width="58%" style="vertical-align:top;padding-right:16px;">
          <p style="margin:0 0 4px 0;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${FRF_MAIL_COLORS.subtleText};">
            Bill &amp; Ship To
          </p>
          <p style="margin:0;font-size:14px;font-weight:700;color:${FRF_MAIL_COLORS.forest};">
            ${escapeHtml(doc.customerName)}
          </p>
          ${
            doc.customerAddress
              ? `<p style="margin:3px 0 0 0;font-size:12px;line-height:1.55;color:${FRF_MAIL_COLORS.bodyText};">${escapeHtml(doc.customerAddress)}</p>`
              : ''
          }
          ${
            doc.customerPhone || doc.customerEmail
              ? `<p style="margin:5px 0 0 0;font-size:12px;color:${FRF_MAIL_COLORS.mutedText};">
                  ${[doc.customerPhone ? escapeHtml(doc.customerPhone) : '', doc.customerEmail ? escapeHtml(doc.customerEmail) : ''].filter(Boolean).join(' &middot; ')}
                </p>`
              : ''
          }
        </td>
        <td class="frf-stack-col frf-stack-gap" width="42%" style="vertical-align:top;">
          <p style="margin:0 0 4px 0;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${FRF_MAIL_COLORS.subtleText};">
            Supply &amp; Shipping Details
          </p>
          <p style="margin:0;font-size:12px;line-height:1.6;color:${FRF_MAIL_COLORS.bodyText};">
            <strong>Place of Supply:</strong> ${escapeHtml(placeOfSupplyLabel)}<br />
            <strong>Country:</strong> ${escapeHtml(doc.destinationCountryCode)}<br />
            <strong>Shipping:</strong> ${escapeHtml(shippingMethodLabel)}
          </p>
        </td>
      </tr>
    </table>`,
    { tone: isCreditNote ? 'terracotta' : 'forest', marginPx: '20px 0 18px 0' },
  );

  // 3. Line Items + Shipping Tax Table (Laravel Markdown table style)
  const itemRows: Array<{ cells: string[]; subtleBg?: boolean }> = doc.items.map((item, idx) => {
    const gstAmt = item.cgstPaise + item.sgstPaise + item.igstPaise;
    const batchNote = item.batchCode
      ? `Batch ${escapeHtml(item.batchCode)}`
      : 'Made-to-order; batch recorded before dispatch';
    const discountNote =
      item.discountPaise && item.discountPaise > 0
        ? `<br /><span style="font-size:11px;color:${FRF_MAIL_COLORS.successText};">Discount applied: -${formatInvoiceInr(item.discountPaise)}</span>`
        : '';

    return {
      cells: [
        `<span style="color:${FRF_MAIL_COLORS.subtleText};font-family:${FRF_MAIL_FONTS.mono};font-size:12px;">${idx + 1}</span>`,
        `<strong style="color:${FRF_MAIL_COLORS.forest};">${escapeHtml(item.title)}</strong><br /><span style="font-size:11px;color:${FRF_MAIL_COLORS.mutedText};">${escapeHtml(item.variant)} &middot; ${batchNote}</span>${discountNote}`,
        `<span style="font-family:${FRF_MAIL_FONTS.mono};font-size:12px;">${escapeHtml(item.hsnCode)}</span>`,
        `<span style="font-family:${FRF_MAIL_FONTS.mono};">${item.quantity}</span>`,
        formatInvoiceInr(item.taxableValuePaise),
        `<span style="display:block;">${formatInvoiceInr(gstAmt)}</span><span style="display:block;font-size:11px;color:${FRF_MAIL_COLORS.subtleText};">${formatGstRate(item.gstRateBps)}</span>`,
        `<strong style="color:${FRF_MAIL_COLORS.forest};">${formatInvoiceInr(item.lineTotalPaise)}</strong>`,
      ],
    };
  });

  if (!isCreditNote && shipping.shippingFeePaise > 0) {
    const shippingSubtitle = isExport
      ? `${escapeHtml(shippingMethodLabel)} &middot; Zero-Rated LUT Export`
      : `${escapeHtml(shippingMethodLabel)} &middot; Composite Supply`;

    itemRows.push({
      subtleBg: true,
      cells: [
        `<span style="color:${FRF_MAIL_COLORS.subtleText};font-family:${FRF_MAIL_FONTS.mono};font-size:12px;">${doc.items.length + 1}</span>`,
        `<strong style="color:${FRF_MAIL_COLORS.forest};">Shipping &amp; Packaging</strong><br /><span style="font-size:11px;color:${FRF_MAIL_COLORS.mutedText};">${shippingSubtitle}</span>`,
        `<span style="font-family:${FRF_MAIL_FONTS.mono};font-size:12px;">${SHIPPING_SAC_CODE}</span>`,
        `<span style="font-family:${FRF_MAIL_FONTS.mono};">1</span>`,
        formatInvoiceInr(shipping.taxableValuePaise),
        `<span style="display:block;">${formatInvoiceInr(shipping.gstAmountPaise)}</span><span style="display:block;font-size:11px;color:${FRF_MAIL_COLORS.subtleText};">${formatGstRate(shipping.shippingGstRateBps)}</span>`,
        `<strong style="color:${FRF_MAIL_COLORS.forest};">${formatInvoiceInr(shipping.shippingFeePaise)}</strong>`,
      ],
    });
  }

  const itemsTableHtml = renderMailTable({
    columns: [
      { label: '#', align: 'left', width: '28px' },
      { label: 'Description', align: 'left' },
      { label: 'HSN / SAC', align: 'left', width: '78px' },
      { label: 'Qty', align: 'right', width: '40px' },
      { label: 'Taxable', align: 'right', width: '92px' },
      { label: 'GST', align: 'right', width: '84px' },
      { label: 'Total', align: 'right', width: '96px' },
    ],
    rows: itemRows,
  });

  // 4. Right-aligned Summary & Tax Totals Table
  const summaryRows: Array<{
    label: string;
    valueHtml: string;
    emphasis?: 'discount' | 'grand' | 'muted' | 'normal';
    topBorder?: boolean;
  }> = [];

  if (!isCreditNote) {
    summaryRows.push({
      label: 'Items Subtotal',
      valueHtml: formatInvoiceInr(itemsSubtotalPaise),
    });

    if (discountPaise > 0) {
      summaryRows.push({
        label: doc.couponCode ? `Discount (${doc.couponCode})` : 'Discount',
        valueHtml: `-${formatInvoiceInr(discountPaise)}`,
        emphasis: 'discount',
      });
    }

    summaryRows.push({
      label: 'Shipping & Delivery',
      valueHtml:
        shipping.shippingFeePaise > 0
          ? formatInvoiceInr(shipping.shippingFeePaise)
          : `<span style="color:${FRF_MAIL_COLORS.successText};font-weight:600;">Free</span>`,
    });
  }

  summaryRows.push({
    label: 'Taxable Value',
    valueHtml: formatInvoiceInr(resolved.taxableTotalPaise),
    emphasis: 'muted',
    topBorder: !isCreditNote,
  });

  if (isExport) {
    summaryRows.push({
      label: 'IGST (0% — Zero-Rated LUT)',
      valueHtml: formatInvoiceInr(0),
      emphasis: 'muted',
    });
  } else if (showIgst) {
    summaryRows.push({
      label: 'IGST',
      valueHtml: formatInvoiceInr(resolved.igstTotalPaise),
      emphasis: 'muted',
    });
  } else {
    summaryRows.push(
      {
        label: 'CGST',
        valueHtml: formatInvoiceInr(resolved.cgstTotalPaise),
        emphasis: 'muted',
      },
      {
        label: 'SGST',
        valueHtml: formatInvoiceInr(resolved.sgstTotalPaise),
        emphasis: 'muted',
      },
    );
  }

  summaryRows.push({
    label: isCreditNote ? 'Total Credit' : 'Grand Total',
    valueHtml: formatInvoiceInr(doc.grandTotalPaise),
    emphasis: 'grand',
    topBorder: true,
  });

  if (!isCreditNote && walletUsedPaise > 0) {
    const netGatewayPaid = Math.max(0, doc.grandTotalPaise - walletUsedPaise);
    summaryRows.push(
      {
        label: 'Paid via First Rain Wallet',
        valueHtml: `-${formatInvoiceInr(walletUsedPaise)}`,
        emphasis: 'muted',
      },
      {
        label: `Paid via ${formatPaymentMethodLabel(doc.paymentMethod)}`,
        valueHtml: formatInvoiceInr(netGatewayPaid),
        emphasis: 'normal',
      },
    );
  }

  const summaryTableRowsHtml = summaryRows
    .map((row) => {
      const borderTop = row.topBorder
        ? row.emphasis === 'grand'
          ? `border-top:2px solid ${FRF_MAIL_COLORS.forest};padding-top:10px;`
          : `border-top:1px solid ${FRF_MAIL_COLORS.border};padding-top:8px;`
        : 'padding-top:5px;';
      const labelColor =
        row.emphasis === 'grand'
          ? FRF_MAIL_COLORS.forest
          : row.emphasis === 'discount'
            ? FRF_MAIL_COLORS.successText
            : FRF_MAIL_COLORS.mutedText;
      const valColor =
        row.emphasis === 'grand'
          ? FRF_MAIL_COLORS.forest
          : row.emphasis === 'discount'
            ? FRF_MAIL_COLORS.successText
            : FRF_MAIL_COLORS.bodyText;
      const fontWeight = row.emphasis === 'grand' ? '700' : row.emphasis === 'discount' ? '600' : '400';
      const fontSize = row.emphasis === 'grand' ? '15px' : '13px';

      return `<tr>
        <td style="${borderTop}padding-bottom:5px;padding-right:16px;font-size:${fontSize};font-weight:${fontWeight};color:${labelColor};">
          ${escapeHtml(row.label)}
        </td>
        <td align="right" style="${borderTop}padding-bottom:5px;text-align:right;font-size:${fontSize};font-weight:${row.emphasis === 'grand' ? '700' : '600'};color:${valColor};font-variant-numeric:tabular-nums;white-space:nowrap;">
          ${row.valueHtml}
        </td>
      </tr>`;
    })
    .join('\n');

  const totalsBlockHtml = `<table role="presentation" class="frf-avoid-break" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin-top:16px;">
    <tr>
      <td align="right">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:340px;margin-left:auto;border-collapse:collapse;">
          ${summaryTableRowsHtml}
        </table>
      </td>
    </tr>
  </table>`;

  // 5. Statutory Subcopy (Laravel subcopy slot inside the white card)
  const declarationText = isExport
    ? `Supply meant for export under Letter of Undertaking (LUT) without payment of Integrated Tax (IGST).${doc.iecCode ? ` IEC: ${escapeHtml(doc.iecCode)}.` : ''}${doc.lutNumber ? ` LUT: ${escapeHtml(doc.lutNumber)}.` : ''}`
    : isCreditNote
      ? 'Statutory GST Credit Note issued against the original tax invoice for an approved refund or return adjustment.'
      : 'All item and delivery prices are inclusive of applicable Indian GST. Shipping GST is computed under the GST composite supply rule.';

  const supportLine =
    doc.supportEmail || doc.whatsappNumber
      ? `<p style="margin:6px 0 0 0;">Questions? Contact us at ${[
          doc.supportEmail
            ? `<a href="mailto:${escapeHtml(doc.supportEmail)}" style="color:${FRF_MAIL_COLORS.terracotta};">${escapeHtml(doc.supportEmail)}</a>`
            : '',
          doc.whatsappNumber ? `WhatsApp ${escapeHtml(doc.whatsappNumber)}` : '',
        ]
          .filter(Boolean)
          .join(' &middot; ')}</p>`
      : '';

  const subcopyHtml = `
    <p style="margin:0;"><strong>Declaration:</strong> ${declarationText}</p>
    <p style="margin:6px 0 0 0;">This is a computer-generated statutory document issued by <strong>${escapeHtml(sellerLegalName)}</strong> and does not require a physical signature.</p>
    ${supportLine}
  `;

  // 6. Optional non-printed top toolbar for browser preview & 1-click PDF saving
  const topBarHtml = options?.includePrintBar
    ? `<div class="frf-no-print" style="background-color:${FRF_MAIL_COLORS.forest};color:${FRF_MAIL_COLORS.canvas};padding:12px 20px;border-bottom:1px solid rgba(255,255,255,0.12);">
        <div style="max-width:720px;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;font-family:${FRF_MAIL_FONTS.body};font-size:13px;">
          <span><strong>Statutory Invoice Preview</strong> &middot; ${escapeHtml(doc.documentNumber)} &mdash; Press <strong>Ctrl+P / Cmd+P</strong> to print or save as PDF.</span>
          <button type="button" onclick="window.print()" style="background-color:${FRF_MAIL_COLORS.canvas};color:${FRF_MAIL_COLORS.forest};border:none;border-radius:6px;padding:8px 16px;font-family:${FRF_MAIL_FONTS.body};font-size:13px;font-weight:700;cursor:pointer;">
            Print / Save PDF
          </button>
        </div>
      </div>`
    : undefined;

  return renderEmailLayout({
    title: `${doc.documentNumber} — ${sellerLegalName}`,
    preheader: `${badgeMap[doc.documentType]} ${doc.documentNumber} for Order ${doc.orderNumber} (${formatInvoiceInr(doc.grandTotalPaise)})`,
    maxWidthPx: 720,
    brandName: sellerLegalName,
    topBarHtml,
    bodyHtml: [invoiceHeaderHtml, billingPanelHtml, itemsTableHtml, totalsBlockHtml].join('\n'),
    subcopyHtml,
  });
}
