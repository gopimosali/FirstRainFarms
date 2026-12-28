import { describe, expect, it } from 'vitest';
import {
  renderContactInquiryEmail,
  renderEmailOtpEmail,
  renderOrderConfirmedEmail,
  renderOrderDeliveredEmail,
  renderRefundProcessedEmail,
} from '@/lib/email/templates';
import { calculateInvoiceTaxTotals, calculateLineGst, calculateShippingGst } from '@/lib/tax/gst';
import {
  renderStatutoryInvoiceHtml,
  resolveInvoiceShippingAndTotals,
  SHIPPING_SAC_CODE,
  type StatutoryInvoiceData,
} from './generator';

function buildDomesticInvoice(overrides?: Partial<StatutoryInvoiceData>): StatutoryInvoiceData {
  const itemGst = calculateLineGst({
    lineTotalPaise: 89900,
    gstRateBps: 500,
    originState: '37',
    destinationState: '37',
    isExport: false,
  });
  const shippingFeePaise = 7900;
  const { shippingGstRateBps, shippingTaxPaise } = calculateShippingGst({
    shippingFeePaise,
    itemGstRatesBps: [500],
    isExport: false,
  });
  const totals = calculateInvoiceTaxTotals({
    items: [itemGst],
    shippingFeePaise,
    shippingGstRateBps,
    shippingTaxPaise,
    originState: '37',
    destinationState: '37',
    isExport: false,
  });

  return {
    documentType: 'TAX_INVOICE',
    documentNumber: 'FRF/26-27/00042',
    issuedAtIso: '2026-12-27T05:30:00.000Z',
    orderNumber: 'FRF-2026-000042',
    customerName: 'Lakshmi Devi',
    customerAddress: '12 Main Road, Guntur, Andhra Pradesh, 522001, IN',
    customerPhone: '+919876543210',
    customerEmail: 'lakshmi@example.com',
    destinationCountryCode: 'IN',
    placeOfSupplyState: 'Andhra Pradesh',
    placeOfSupplyStateCode: '37',
    originState: 'Andhra Pradesh',
    originStateCode: '37',
    iecCode: null,
    lutNumber: null,
    sellerLegalName: 'First Rain Farms',
    sellerFssaiLicenseNo: '10126000000123',
    supportEmail: 'care@firstrainfarms.com',
    paymentMethod: 'MANUAL_UPI',
    paymentReference: 'UTR99887766',
    items: [
      {
        title: 'Cultured Cow Ghee',
        variant: '500 ml Glass Jar',
        sku: 'FRF-GHEE-500',
        batchCode: 'FRF-GHEE-20261220',
        hsnCode: '04059020',
        quantity: 1,
        taxableValuePaise: itemGst.taxableValuePaise,
        gstRateBps: 500,
        cgstPaise: itemGst.cgstPaise,
        sgstPaise: itemGst.sgstPaise,
        igstPaise: itemGst.igstPaise,
        lineTotalPaise: itemGst.lineTotalPaise,
      },
    ],
    subtotalPaise: 89900,
    discountPaise: 0,
    shippingFeePaise,
    shippingGstRateBps,
    shippingTaxPaise,
    shippingLabel: 'Standard India Delivery',
    taxableTotalPaise: totals.taxableTotalPaise,
    cgstTotalPaise: totals.cgstTotalPaise,
    sgstTotalPaise: totals.sgstTotalPaise,
    igstTotalPaise: totals.igstTotalPaise,
    grandTotalPaise: 89900 + shippingFeePaise,
    ...overrides,
  };
}

describe('Statutory Invoice & Laravel-Style Shared Email Layout', () => {
  it('includes shipping line item (SAC 996812) and summary row on paid-shipping invoices', () => {
    const doc = buildDomesticInvoice();
    const html = renderStatutoryInvoiceHtml(doc);

    expect(html).toContain('Shipping &amp; Packaging');
    expect(html).toContain(SHIPPING_SAC_CODE);
    expect(html).toContain('Shipping &amp; Delivery');
    expect(html).toContain('₹79.00');
    expect(html).toContain('₹978.00');
    expect(html).toContain('FRF/26-27/00042');
    expect(html).toContain('10126000000123');
    // Uses Laravel-style warm cream outer wrapper and elevated white card
    expect(html).toContain('#F4EEE1');
    expect(html).toContain('background-color:#FFFFFF');
    // Print toolbar omitted by default
    expect(html).not.toContain('Print / Save PDF');
  });

  it('reconciles historical pre-fix invoices whose stored tax columns omitted shipping', () => {
    const itemGst = calculateLineGst({
      lineTotalPaise: 89900,
      gstRateBps: 500,
      originState: '37',
      destinationState: '37',
      isExport: false,
    });
    const legacyDoc = buildDomesticInvoice({
      // Simulate historical invoice row that only summed item taxes while grandTotal included ₹79 shipping
      taxableTotalPaise: itemGst.taxableValuePaise,
      cgstTotalPaise: itemGst.cgstPaise,
      sgstTotalPaise: itemGst.sgstPaise,
      igstTotalPaise: 0,
      grandTotalPaise: 89900 + 7900,
    });

    const resolved = resolveInvoiceShippingAndTotals(legacyDoc);
    expect(
      resolved.taxableTotalPaise +
        resolved.cgstTotalPaise +
        resolved.sgstTotalPaise +
        resolved.igstTotalPaise,
    ).toBe(97800);
    expect(resolved.shipping.shippingFeePaise).toBe(7900);
  });

  it('does not double-count shipping on newly issued invoices where stored totals already include shipping', () => {
    const doc = buildDomesticInvoice();
    const resolved = resolveInvoiceShippingAndTotals(doc);
    expect(
      resolved.taxableTotalPaise +
        resolved.cgstTotalPaise +
        resolved.sgstTotalPaise +
        resolved.igstTotalPaise,
    ).toBe(doc.grandTotalPaise);
  });

  it('shows Free shipping in summary without adding a ₹0 shipping line row', () => {
    const itemGst = calculateLineGst({
      lineTotalPaise: 120000,
      gstRateBps: 500,
      originState: '37',
      destinationState: '37',
      isExport: false,
    });
    const doc = buildDomesticInvoice({
      items: [
        {
          title: 'Cultured Cow Ghee',
          variant: '1 L Glass Jar',
          sku: 'FRF-GHEE-1L',
          batchCode: 'FRF-GHEE-20261220',
          hsnCode: '04059020',
          quantity: 1,
          taxableValuePaise: itemGst.taxableValuePaise,
          gstRateBps: 500,
          cgstPaise: itemGst.cgstPaise,
          sgstPaise: itemGst.sgstPaise,
          igstPaise: 0,
          lineTotalPaise: 120000,
        },
      ],
      subtotalPaise: 120000,
      shippingFeePaise: 0,
      shippingGstRateBps: 0,
      shippingTaxPaise: 0,
      taxableTotalPaise: itemGst.taxableValuePaise,
      cgstTotalPaise: itemGst.cgstPaise,
      sgstTotalPaise: itemGst.sgstPaise,
      igstTotalPaise: 0,
      grandTotalPaise: 120000,
    });

    const html = renderStatutoryInvoiceHtml(doc, { includePrintBar: true });
    expect(html).not.toContain('Shipping &amp; Packaging');
    expect(html).toContain('Shipping &amp; Delivery');
    expect(html).toContain('>Free<');
    expect(html).toContain('Print / Save PDF');
  });

  it('renders zero-rated LUT export invoice with export freight and LUT details', () => {
    const doc = buildDomesticInvoice({
      documentType: 'EXPORT_INVOICE',
      documentNumber: 'FRF-EXP/26-27/00005',
      destinationCountryCode: 'US',
      placeOfSupplyState: 'California',
      placeOfSupplyStateCode: null,
      iecCode: 'AAECF1234K',
      lutNumber: 'AD370426000001A',
      items: [
        {
          title: 'Sun-Dried Turmeric Powder',
          variant: '500 g',
          sku: 'FRF-TUR-500',
          batchCode: 'FRF-TUR-20261201',
          hsnCode: '09103030',
          quantity: 2,
          taxableValuePaise: 120000,
          gstRateBps: 0,
          cgstPaise: 0,
          sgstPaise: 0,
          igstPaise: 0,
          lineTotalPaise: 120000,
        },
      ],
      subtotalPaise: 120000,
      shippingFeePaise: 240000,
      shippingGstRateBps: 0,
      shippingTaxPaise: 0,
      taxableTotalPaise: 360000,
      cgstTotalPaise: 0,
      sgstTotalPaise: 0,
      igstTotalPaise: 0,
      grandTotalPaise: 360000,
    });

    const html = renderStatutoryInvoiceHtml(doc);
    expect(html).toContain('Zero-Rated Export Invoice');
    expect(html).toContain('AAECF1234K');
    expect(html).toContain('AD370426000001A');
    expect(html).toContain('IGST (0% — Zero-Rated LUT)');
    expect(html).toContain('₹2,400.00');
    expect(html).toContain('₹3,600.00');
  });

  it('renders transactional emails on the same Laravel-style layout and escapes untrusted text', () => {
    const confirmed = renderOrderConfirmedEmail({
      orderNumber: 'FRF-2026-000042',
      customerName: 'Asha <script>alert(1)</script>',
      invoiceNumber: 'FRF/26-27/00042',
      subtotalPaise: 89900,
      discountPaise: 5000,
      couponCode: 'HARVEST50',
      shippingFeePaise: 7900,
      grandTotalPaise: 92800,
      items: [{ title: 'Cultured Cow Ghee', variant: '500 ml', quantity: 1, lineTotalPaise: 84900 }],
      trackUrl: 'https://firstrainfarms.com/track-order?order=FRF-2026-000042',
      supportEmail: 'care@firstrainfarms.com',
    });

    expect(confirmed).toContain('#F4EEE1');
    expect(confirmed).toContain('Track Your Order');
    expect(confirmed).toContain('Shipping &amp; Packaging');
    expect(confirmed).toContain('&lt;script&gt;');
    expect(confirmed).not.toContain('<script>alert(1)</script>');

    const refund = renderRefundProcessedEmail({
      orderNumber: 'FRF-2026-000042',
      customerName: 'Asha',
      refundAmountPaise: 25000,
      creditNoteNumber: 'FRF-CN/26-27/00001',
      trackUrl: 'https://firstrainfarms.com/track-order?order=FRF-2026-000042',
    });
    expect(refund).toContain('FRF-CN/26-27/00001');
    expect(refund).toContain('Refund Processed');

    const delivered = renderOrderDeliveredEmail({
      orderNumber: 'FRF-2026-000042',
      customerName: 'Asha',
      trackUrl: 'https://firstrainfarms.com/track-order?order=FRF-2026-000042',
    });
    expect(delivered).toContain('Order Delivered');

    const contact = renderContactInquiryEmail({
      referenceCode: 'MSG-ABC123',
      topicLabel: 'Order & Delivery Help',
      senderName: 'Ravi',
      phone: '+919999999999',
      email: 'ravi@example.com',
      orderNumber: 'FRF-2026-000042',
      message: 'Where is my jar?',
    });
    expect(contact).toContain('MSG-ABC123');
    expect(contact).toContain('Where is my jar?');

    const otpHtml = renderEmailOtpEmail({
      otp: '482915',
      email: 'shopper@example.com',
      supportEmail: 'hello@firstrainfarms.com',
    });
    expect(otpHtml).toContain('https://cdn.firstrainfarms.com/brand/logo-horizontal-light.png');
    expect(otpHtml).not.toContain('Life Grows Here, Naturally.');
    expect(otpHtml).toContain('>482915</code>');
    expect(otpHtml).not.toContain('4 8 2 9 1 5');
    expect(otpHtml).toContain('user-select:all');
    expect(otpHtml).toContain('Valid for 30 minutes');
    expect(otpHtml).toContain('shopper@example.com');
    expect(otpHtml).toContain('Sign-In Code');
    expect(otpHtml).toContain('hello@firstrainfarms.com');
  });
});
