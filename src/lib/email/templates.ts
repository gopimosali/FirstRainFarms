import { formatInrFromPaise } from '@/lib/tax/gst';
import {
  escapeHtml,
  FRF_MAIL_COLORS,
  FRF_MAIL_FONTS,
  renderEmailLayout,
  renderMailButton,
  renderMailHeading,
  renderMailKeyValueList,
  renderMailOtpCodeBox,
  renderMailPanel,
  renderMailParagraph,
  renderMailSignoff,
  renderMailTable,
} from './layout';

export interface OrderConfirmedEmailData {
  orderNumber: string;
  customerName: string;
  invoiceNumber?: string | null;
  subtotalPaise: number;
  discountPaise: number;
  couponCode?: string | null;
  shippingFeePaise: number;
  walletUsedPaise?: number;
  grandTotalPaise: number;
  isExport?: boolean;
  items: Array<{
    title: string;
    variant: string;
    quantity: number;
    lineTotalPaise: number;
  }>;
  trackUrl: string;
  supportEmail?: string;
}

export function renderOrderConfirmedEmail(data: OrderConfirmedEmailData): string {
  const metaRows: Array<{ label: string; valueHtml: string }> = [
    {
      label: 'Order Number',
      valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.orderNumber)}</strong>`,
    },
    ...(data.invoiceNumber
      ? [
          {
            label: 'Invoice #',
            valueHtml: `<span style="font-family:${FRF_MAIL_FONTS.mono};font-weight:600;">${escapeHtml(data.invoiceNumber)}</span>`,
          },
        ]
      : []),
    {
      label: 'Total Paid',
      valueHtml: `<strong>${formatInrFromPaise(data.grandTotalPaise)}</strong>`,
    },
    {
      label: 'Shipping',
      valueHtml:
        data.shippingFeePaise > 0
          ? `${formatInrFromPaise(data.shippingFeePaise)}${data.isExport ? ' (Weekly Consolidated Export)' : ''}`
          : '<span style="color:#1F6B45;font-weight:600;">Free</span>',
    },
  ];

  const itemsTable =
    data.items.length > 0
      ? renderMailTable({
          columns: [
            { label: 'Item', align: 'left' },
            { label: 'Qty', align: 'right', width: '52px' },
            { label: 'Amount', align: 'right', width: '100px' },
          ],
          rows: [
            ...data.items.map((item) => ({
              cells: [
                `<strong style="color:${FRF_MAIL_COLORS.forest};">${escapeHtml(item.title)}</strong><br /><span style="font-size:12px;color:${FRF_MAIL_COLORS.mutedText};">${escapeHtml(item.variant)}</span>`,
                String(item.quantity),
                `<strong>${formatInrFromPaise(item.lineTotalPaise)}</strong>`,
              ],
            })),
            ...(data.discountPaise > 0
              ? [
                  {
                    cells: [
                      `<span style="color:${FRF_MAIL_COLORS.successText};">Discount${data.couponCode ? ` (${escapeHtml(data.couponCode)})` : ''}</span>`,
                      '',
                      `<span style="color:${FRF_MAIL_COLORS.successText};font-weight:600;">-${formatInrFromPaise(data.discountPaise)}</span>`,
                    ],
                  },
                ]
              : []),
            {
              subtleBg: true,
              cells: [
                `<span style="color:${FRF_MAIL_COLORS.mutedText};">Shipping &amp; Packaging</span>`,
                '',
                data.shippingFeePaise > 0
                  ? formatInrFromPaise(data.shippingFeePaise)
                  : `<span style="color:${FRF_MAIL_COLORS.successText};font-weight:600;">Free</span>`,
              ],
            },
            {
              cells: [
                `<strong style="color:${FRF_MAIL_COLORS.forest};">Grand Total</strong>`,
                '',
                `<strong style="font-size:15px;color:${FRF_MAIL_COLORS.forest};">${formatInrFromPaise(data.grandTotalPaise)}</strong>`,
              ],
            },
          ],
        })
      : '';

  const bodyHtml = [
    renderMailHeading(`Namaste ${data.customerName},`, {
      subtitle: 'Thank you for supporting village farmers directly through First Rain Farms.',
    }),
    renderMailParagraph(
      `Your payment has been received and your order <strong>${escapeHtml(data.orderNumber)}</strong> is confirmed. Our village partner and farm hub team are preparing your fresh batch with care.`,
    ),
    renderMailPanel(renderMailKeyValueList(metaRows), { tone: 'forest' }),
    itemsTable,
    renderMailButton({
      label: 'Track Your Order',
      href: data.trackUrl,
      variant: 'primary',
    }),
    renderMailSignoff('With gratitude,', 'The First Rain Farms Team'),
  ].join('\n');

  const subcopyHtml = [
    `If you're having trouble clicking the "Track Your Order" button, copy and paste this URL into your browser: <a href="${escapeHtml(data.trackUrl)}" style="color:${FRF_MAIL_COLORS.terracotta};word-break:break-all;">${escapeHtml(data.trackUrl)}</a>`,
    data.supportEmail
      ? `<br />Questions about your harvest or delivery? Reply to <a href="mailto:${escapeHtml(data.supportEmail)}" style="color:${FRF_MAIL_COLORS.terracotta};">${escapeHtml(data.supportEmail)}</a>.`
      : '',
  ].join('');

  return renderEmailLayout({
    title: `Order Confirmed (${data.orderNumber}) — First Rain Farms`,
    preheader: `Your First Rain Farms order ${data.orderNumber} (${formatInrFromPaise(data.grandTotalPaise)}) is confirmed.`,
    headerTag: 'Order Confirmed',
    bodyHtml,
    subcopyHtml,
  });
}

export function renderRefundProcessedEmail(data: {
  orderNumber: string;
  customerName: string;
  refundAmountPaise: number;
  creditNoteNumber?: string | null;
  trackUrl: string;
  supportEmail?: string;
}): string {
  const rows: Array<{ label: string; valueHtml: string }> = [
    {
      label: 'Order Number',
      valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.orderNumber)}</strong>`,
    },
    {
      label: 'Refund Amount',
      valueHtml: `<strong>${formatInrFromPaise(data.refundAmountPaise)}</strong>`,
    },
    ...(data.creditNoteNumber
      ? [
          {
            label: 'GST Credit Note',
            valueHtml: `<span style="font-family:${FRF_MAIL_FONTS.mono};font-weight:600;">${escapeHtml(data.creditNoteNumber)}</span>`,
          },
        ]
      : []),
  ];

  const bodyHtml = [
    renderMailHeading(`Namaste ${data.customerName},`, {
      subtitle: 'Your refund has been processed.',
    }),
    renderMailParagraph(
      `We have processed a refund of <strong>${formatInrFromPaise(data.refundAmountPaise)}</strong> for your order <strong>${escapeHtml(data.orderNumber)}</strong>. Bank or UPI refunds typically reflect within 3–5 business days, while First Rain Wallet credits are available immediately.`,
    ),
    renderMailPanel(renderMailKeyValueList(rows), { tone: 'terracotta' }),
    renderMailButton({
      label: 'View Order Details',
      href: data.trackUrl,
      variant: 'primary',
    }),
    renderMailSignoff('Warm regards,', 'The First Rain Farms Team'),
  ].join('\n');

  const subcopyHtml = data.supportEmail
    ? `Need help with this refund? Reach us anytime at <a href="mailto:${escapeHtml(data.supportEmail)}" style="color:${FRF_MAIL_COLORS.terracotta};">${escapeHtml(data.supportEmail)}</a>.`
    : undefined;

  return renderEmailLayout({
    title: `Refund Processed (${data.orderNumber}) — First Rain Farms`,
    preheader: `Refund of ${formatInrFromPaise(data.refundAmountPaise)} processed for order ${data.orderNumber}.`,
    headerTag: 'Refund Processed',
    bodyHtml,
    subcopyHtml,
  });
}

function sanitizeHttpUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface OrderDeliveredEmailData {
  orderNumber: string;
  customerName: string;
  trackUrl: string;
  supportEmail?: string;
  isPartialDelivery?: boolean;
  deliveredItems?: Array<{
    title: string;
    variant: string;
    quantity: number;
  }>;
}

export function renderOrderDeliveredEmail(data: OrderDeliveredEmailData): string {
  const isPartial = Boolean(data.isPartialDelivery);
  const itemsTable =
    data.deliveredItems && data.deliveredItems.length > 0
      ? renderMailTable({
          columns: [
            { label: 'Delivered Harvest Item', align: 'left' },
            { label: 'Qty', align: 'right', width: '56px' },
          ],
          rows: data.deliveredItems.map((item) => ({
            cells: [
              `<strong style="color:${FRF_MAIL_COLORS.forest};">${escapeHtml(item.title)}</strong><br /><span style="font-size:12px;color:${FRF_MAIL_COLORS.mutedText};">${escapeHtml(item.variant)}</span>`,
              String(item.quantity),
            ],
          })),
        })
      : '';

  const bodyHtml = [
    renderMailHeading(`Namaste ${data.customerName},`, {
      subtitle: isPartial
        ? 'Part of your village harvest order has arrived.'
        : 'Your village harvest has arrived.',
    }),
    renderMailParagraph(
      isPartial
        ? `A shipment from your First Rain Farms order <strong>${escapeHtml(data.orderNumber)}</strong> has been delivered. Remaining items from other village partners will arrive in their own fresh parcel.`
        : `Your First Rain Farms order <strong>${escapeHtml(data.orderNumber)}</strong> has been delivered. We hope these authentic, thoughtfully sourced foods bring warmth and traditional village goodness to your kitchen.`,
    ),
    itemsTable,
    renderMailPanel(
      `<strong>Batch Traceability Tip:</strong> Scan the QR code on your jar or pack to view the village origin, harvest date, and batch details for your order.`,
      { tone: 'forest' },
    ),
    renderMailButton({
      label: 'View Order & Traceability',
      href: data.trackUrl,
      variant: 'primary',
    }),
    renderMailSignoff('Enjoy pure village harvests,', 'The First Rain Farms Team'),
  ].join('\n');

  const subcopyHtml = data.supportEmail
    ? `If anything arrived damaged or isn't right, please contact us within 48 hours at <a href="mailto:${escapeHtml(data.supportEmail)}" style="color:${FRF_MAIL_COLORS.terracotta};">${escapeHtml(data.supportEmail)}</a>.`
    : undefined;

  return renderEmailLayout({
    title: `${isPartial ? 'Part of Your Order Delivered' : 'Delivered'} (${data.orderNumber}) — First Rain Farms`,
    preheader: isPartial
      ? `A shipment from your First Rain Farms order ${data.orderNumber} has been delivered.`
      : `Your First Rain Farms order ${data.orderNumber} has been delivered.`,
    headerTag: isPartial ? 'Partial Delivery' : 'Order Delivered',
    bodyHtml,
    subcopyHtml,
  });
}

export function renderContactInquiryEmail(data: {
  referenceCode: string;
  topicLabel: string;
  senderName: string;
  phone: string | null;
  email: string | null;
  orderNumber: string | null;
  message: string;
}): string {
  const metaRows: Array<{ label: string; valueHtml: string }> = [
    {
      label: 'Reference',
      valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.referenceCode)}</strong>`,
    },
    { label: 'Topic', valueHtml: escapeHtml(data.topicLabel) },
    { label: 'From', valueHtml: `<strong>${escapeHtml(data.senderName)}</strong>` },
    ...(data.phone
      ? [{ label: 'Phone / WhatsApp', valueHtml: `<span style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.phone)}</span>` }]
      : []),
    ...(data.email
      ? [
          {
            label: 'Email',
            valueHtml: `<a href="mailto:${escapeHtml(data.email)}" style="color:${FRF_MAIL_COLORS.terracotta};">${escapeHtml(data.email)}</a>`,
          },
        ]
      : []),
    ...(data.orderNumber
      ? [{ label: 'Order #', valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.orderNumber)}</strong>` }]
      : []),
  ];

  const bodyHtml = [
    renderMailHeading(data.topicLabel, {
      subtitle: `Website inquiry submitted by ${data.senderName}`,
    }),
    renderMailPanel(renderMailKeyValueList(metaRows), { tone: 'forest' }),
    renderMailParagraph(
      `<strong style="color:${FRF_MAIL_COLORS.forest};">Message:</strong>`,
      { marginTopPx: 18, marginBottomPx: 6 },
    ),
    renderMailPanel(
      `<div style="white-space:pre-wrap;font-size:14px;line-height:1.65;color:${FRF_MAIL_COLORS.bodyText};">${escapeHtml(data.message)}</div>`,
      { tone: 'neutral', marginPx: '8px 0 4px 0' },
    ),
  ].join('\n');

  return renderEmailLayout({
    title: `[${data.referenceCode}] ${data.topicLabel} — First Rain Farms`,
    preheader: `${data.senderName}: ${data.message.slice(0, 90)}`,
    headerTag: `Inquiry · ${data.referenceCode}`,
    bodyHtml,
    subcopyHtml: 'Logged automatically in First Rain Farms audit records.',
  });
}

export function renderOpsAlertEmail(data: {
  eventName: string;
  aggregateId: string;
  payload: unknown;
}): string {
  const metaRows = [
    { label: 'Event', valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.eventName)}</strong>` },
    { label: 'Order / Ref ID', valueHtml: `<span style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.aggregateId)}</span>` },
  ];

  const bodyHtml = [
    renderMailHeading('Urgent Payment Exception', {
      subtitle: 'Automated operations alert requiring immediate review.',
    }),
    renderMailPanel(renderMailKeyValueList(metaRows), { tone: 'terracotta' }),
    `<pre style="margin:16px 0 0 0;padding:14px 16px;background-color:${FRF_MAIL_COLORS.panelBg};border:1px solid ${FRF_MAIL_COLORS.border};border-radius:6px;font-family:${FRF_MAIL_FONTS.mono};font-size:12px;line-height:1.5;color:${FRF_MAIL_COLORS.forest};overflow-x:auto;white-space:pre-wrap;">${escapeHtml(JSON.stringify(data.payload, null, 2))}</pre>`,
  ].join('\n');

  return renderEmailLayout({
    title: `[URGENT] ${data.eventName} — First Rain Farms Ops`,
    preheader: `Payment exception ${data.eventName} for ${data.aggregateId}`,
    headerTag: 'Ops Alert',
    bodyHtml,
    subcopyHtml: 'Generated by First Rain Farms transactional outbox monitor.',
  });
}

export function renderComplianceAlertEmail(data: {
  heading: string;
  subtitle: string;
  tag: string;
  summaryHtml: string;
  details: Array<{ label: string; value: string }>;
  actionLabel?: string;
  actionUrl?: string;
}): string {
  const bodyHtml = [
    renderMailHeading(data.heading, { subtitle: data.subtitle }),
    renderMailParagraph(data.summaryHtml),
    renderMailPanel(
      renderMailKeyValueList(
        data.details.map((d) => ({ label: d.label, valueHtml: `<strong>${escapeHtml(d.value)}</strong>` })),
      ),
      { tone: 'terracotta' },
    ),
    ...(data.actionLabel && data.actionUrl
      ? [renderMailButton({ label: data.actionLabel, href: data.actionUrl, variant: 'primary' })]
      : []),
  ].join('\n');

  return renderEmailLayout({
    title: `${data.heading} — First Rain Farms`,
    preheader: data.subtitle,
    headerTag: data.tag,
    bodyHtml,
    subcopyHtml: 'Automated compliance reminder from First Rain Farms.',
  });
}

export interface EmailOtpEmailData {
  otp: string;
  email: string;
  expiresInMinutes?: number;
  supportEmail?: string;
}

export function renderEmailOtpEmail(data: EmailOtpEmailData): string {
  const expiresInMinutes = data.expiresInMinutes ?? 30;
  const supportEmail = data.supportEmail ?? 'hello@firstrainfarms.com';
  const cleanCode = data.otp.trim();

  const bodyHtml = [
    renderMailHeading('Your sign-in verification code', {
      subtitle: 'Use this one-time code to continue to your First Rain Farms account.',
    }),
    renderMailParagraph(
      `Your First Rain Farms verification code for <strong>${escapeHtml(data.email)}</strong> is below. Click or tap the code to select and copy it:`,
    ),
    renderMailOtpCodeBox({
      code: cleanCode,
      caption: `Tap or double-click to copy · Valid for ${expiresInMinutes} minutes · Single-use code`,
    }),
    renderMailPanel(
      `<strong style="color:${FRF_MAIL_COLORS.forest};">Keep this code private</strong><br />First Rain Farms will never ask you to share a sign-in code over phone or WhatsApp.`,
      { tone: 'neutral', marginPx: '16px 0 0 0' },
    ),
    renderMailSignoff('Warm regards,', 'The First Rain Farms Team'),
  ].join('\n');

  const subcopyHtml = `Didn&rsquo;t request this sign-in code? You can safely ignore this email &mdash; no changes were made to your account. Need help? Write to us at <a href="mailto:${escapeHtml(supportEmail)}" style="color:${FRF_MAIL_COLORS.terracotta};">${escapeHtml(supportEmail)}</a>.`;

  return renderEmailLayout({
    title: `${cleanCode} is your First Rain Farms verification code`,
    preheader: `Your First Rain Farms verification code is ${cleanCode} (valid for ${expiresInMinutes} minutes).`,
    headerTag: 'Sign-In Code',
    bodyHtml,
    subcopyHtml,
  });
}

export interface OrderPlacedAwaitingPaymentEmailData {
  orderNumber: string;
  customerName: string;
  amountDuePaise: number;
  grandTotalPaise: number;
  upiId: string;
  upiPayeeName: string;
  paymentNote?: string;
  items: Array<{
    title: string;
    variant: string;
    quantity: number;
    lineTotalPaise: number;
  }>;
  orderUrl: string;
  trackUrl?: string;
  supportEmail?: string;
}

export function renderOrderPlacedAwaitingPaymentEmail(
  data: OrderPlacedAwaitingPaymentEmailData,
): string {
  const metaRows: Array<{ label: string; valueHtml: string }> = [
    {
      label: 'Order Number',
      valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.orderNumber)}</strong>`,
    },
    {
      label: 'Amount to Pay',
      valueHtml: `<strong>${formatInrFromPaise(data.amountDuePaise)}</strong>`,
    },
    {
      label: 'UPI ID',
      valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.upiId)}</strong> (${escapeHtml(data.upiPayeeName)})`,
    },
  ];

  const itemsTable =
    data.items.length > 0
      ? renderMailTable({
          columns: [
            { label: 'Item', align: 'left' },
            { label: 'Qty', align: 'right', width: '52px' },
            { label: 'Amount', align: 'right', width: '100px' },
          ],
          rows: [
            ...data.items.map((item) => ({
              cells: [
                `<strong style="color:${FRF_MAIL_COLORS.forest};">${escapeHtml(item.title)}</strong><br /><span style="font-size:12px;color:${FRF_MAIL_COLORS.mutedText};">${escapeHtml(item.variant)}</span>`,
                String(item.quantity),
                `<strong>${formatInrFromPaise(item.lineTotalPaise)}</strong>`,
              ],
            })),
            {
              cells: [
                `<strong style="color:${FRF_MAIL_COLORS.forest};">Order Total</strong>`,
                '',
                `<strong style="font-size:15px;color:${FRF_MAIL_COLORS.forest};">${formatInrFromPaise(data.grandTotalPaise)}</strong>`,
              ],
            },
          ],
        })
      : '';

  const bodyHtml = [
    renderMailHeading(`Namaste ${data.customerName},`, {
      subtitle: 'We have received your order — complete UPI payment to confirm.',
    }),
    renderMailParagraph(
      `Complete your UPI payment for order <strong>${escapeHtml(data.orderNumber)}</strong> using the details below and tap <strong>I Have Paid</strong> on your order page — no extra step needed, our team verifies your UPI payment and confirms your order shortly.`,
    ),
    renderMailPanel(renderMailKeyValueList(metaRows), { tone: 'terracotta' }),
    ...(data.paymentNote
      ? [
          renderMailParagraph(
            `<span style="font-size:13px;color:${FRF_MAIL_COLORS.mutedText};">${escapeHtml(data.paymentNote)}</span>`,
            { marginTopPx: 8, marginBottomPx: 8 },
          ),
        ]
      : []),
    itemsTable,
    renderMailButton({
      label: 'Complete UPI Payment',
      href: data.trackUrl ?? data.orderUrl,
      variant: 'primary',
    }),
    renderMailSignoff('With gratitude,', 'The First Rain Farms Team'),
  ].join('\n');

  const subcopyHtml = [
    data.trackUrl
      ? `Works on any phone or browser: open <a href="${escapeHtml(data.trackUrl)}" style="color:${FRF_MAIL_COLORS.terracotta};word-break:break-all;">${escapeHtml(data.trackUrl)}</a> and enter your checkout mobile number to view your UPI payment details.`
      : `Order page: <a href="${escapeHtml(data.orderUrl)}" style="color:${FRF_MAIL_COLORS.terracotta};word-break:break-all;">${escapeHtml(data.orderUrl)}</a>`,
    data.trackUrl
      ? `<br />Same browser or signed in? You can also open your direct order confirmation at <a href="${escapeHtml(data.orderUrl)}" style="color:${FRF_MAIL_COLORS.terracotta};word-break:break-all;">${escapeHtml(data.orderUrl)}</a>.`
      : '',
    data.supportEmail
      ? `<br />Need help completing payment? Write to <a href="mailto:${escapeHtml(data.supportEmail)}" style="color:${FRF_MAIL_COLORS.terracotta};">${escapeHtml(data.supportEmail)}</a>.`
      : '',
  ].join('');

  return renderEmailLayout({
    title: `Order Received — Awaiting UPI Payment (${data.orderNumber}) — First Rain Farms`,
    preheader: `Order ${data.orderNumber} (${formatInrFromPaise(data.amountDuePaise)}) — pay via UPI to confirm.`,
    headerTag: 'Awaiting Payment',
    bodyHtml,
    subcopyHtml,
  });
}

export interface OrderShippedEmailData {
  orderNumber: string;
  customerName: string;
  courierName: string;
  awbCode: string;
  trackingUrl?: string | null;
  dispatchType?: 'COURIER' | 'LOCAL_RIDER' | 'SHIPROCKET';
  deliveryNote?: string | null;
  isPartialShipment?: boolean;
  items: Array<{
    title: string;
    variant: string;
    quantity: number;
  }>;
  trackUrl: string;
  supportEmail?: string;
}

export function renderOrderShippedEmail(data: OrderShippedEmailData): string {
  const isLocalRider = data.dispatchType === 'LOCAL_RIDER';
  const isPartial = Boolean(data.isPartialShipment);
  const metaRows: Array<{ label: string; valueHtml: string }> = [
    {
      label: 'Order Number',
      valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.orderNumber)}</strong>`,
    },
    {
      label: isLocalRider ? 'Delivery Partner' : 'Courier',
      valueHtml: `<strong>${escapeHtml(data.courierName)}</strong>`,
    },
    {
      label: isLocalRider ? 'Dispatch Ref' : 'Tracking / AWB',
      valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.awbCode)}</strong>`,
    },
    ...(data.deliveryNote
      ? [{ label: 'Delivery Note', valueHtml: escapeHtml(data.deliveryNote) }]
      : []),
  ];

  const itemsTable =
    data.items.length > 0
      ? renderMailTable({
          columns: [
            { label: 'Packed Harvest Item', align: 'left' },
            { label: 'Qty', align: 'right', width: '56px' },
          ],
          rows: data.items.map((item) => ({
            cells: [
              `<strong style="color:${FRF_MAIL_COLORS.forest};">${escapeHtml(item.title)}</strong><br /><span style="font-size:12px;color:${FRF_MAIL_COLORS.mutedText};">${escapeHtml(item.variant)}</span>`,
              String(item.quantity),
            ],
          })),
        })
      : '';

  const safeTrackingUrl = sanitizeHttpUrl(data.trackingUrl);
  const primaryHref = safeTrackingUrl ?? data.trackUrl;
  const primaryLabel = safeTrackingUrl ? 'Track Courier Live' : 'Track Your Order';

  const bodyHtml = [
    renderMailHeading(`Namaste ${data.customerName},`, {
      subtitle: isLocalRider
        ? 'Your fresh village harvest is out for local delivery.'
        : isPartial
          ? 'Part of your First Rain Farms order has been dispatched.'
          : 'Your First Rain Farms order has been dispatched.',
    }),
    renderMailParagraph(
      isLocalRider
        ? `Your order <strong>${escapeHtml(data.orderNumber)}</strong> has left our farm hub with our local delivery rider and is on its way to you.`
        : isPartial
          ? `Items from your order <strong>${escapeHtml(data.orderNumber)}</strong> have been packed and handed over to <strong>${escapeHtml(data.courierName)}</strong>. Any remaining items from other village partners will ship separately.`
          : `Your order <strong>${escapeHtml(data.orderNumber)}</strong> has been packed with care and handed over to <strong>${escapeHtml(data.courierName)}</strong>.`,
    ),
    renderMailPanel(renderMailKeyValueList(metaRows), { tone: 'forest' }),
    itemsTable,
    renderMailButton({
      label: primaryLabel,
      href: primaryHref,
      variant: 'primary',
    }),
    renderMailSignoff('From village farms to your kitchen,', 'The First Rain Farms Team'),
  ].join('\n');

  const subcopyHtml = [
    `View full order status and QR batch traceability anytime: <a href="${escapeHtml(data.trackUrl)}" style="color:${FRF_MAIL_COLORS.terracotta};word-break:break-all;">${escapeHtml(data.trackUrl)}</a>`,
    data.supportEmail
      ? `<br />Questions about delivery? Reach us at <a href="mailto:${escapeHtml(data.supportEmail)}" style="color:${FRF_MAIL_COLORS.terracotta};">${escapeHtml(data.supportEmail)}</a>.`
      : '',
  ].join('');

  return renderEmailLayout({
    title: `Order Shipped (${data.orderNumber}) — First Rain Farms`,
    preheader: `Your order ${data.orderNumber} has shipped via ${data.courierName} (${data.awbCode}).`,
    headerTag: isLocalRider ? 'Out for Delivery' : 'Order Shipped',
    bodyHtml,
    subcopyHtml,
  });
}

export type OrderManagerEventStage =
  | 'NEW_ORDER_PENDING_UPI'
  | 'MANUAL_UTR_SUBMITTED'
  | 'PAYMENT_CONFIRMED'
  | 'VENDOR_READY_TO_SHIP'
  | 'ORDER_SHIPPED'
  | 'ORDER_DELIVERED'
  | 'SHIPMENT_EXCEPTION'
  | 'ORDER_CANCELLED'
  | 'ORDER_REFUNDED';

export interface OrderManagerUpdateEmailData {
  stage: OrderManagerEventStage;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  destinationSummary: string;
  grandTotalPaise: number;
  amountDuePaise?: number;
  paymentStatus: string;
  fulfillmentStatus: string;
  paymentMethod?: string | null;
  paymentRef?: string | null;
  invoiceNumber?: string | null;
  creditNoteNumber?: string | null;
  refundAmountPaise?: number;
  courierName?: string | null;
  awbCode?: string | null;
  trackingUrl?: string | null;
  alertNote?: string | null;
  isExport?: boolean;
  hasMadeToOrder?: boolean;
  vendorSummary?: string | null;
  items: Array<{
    title: string;
    variant: string;
    quantity: number;
    lineTotalPaise: number;
    vendorName?: string;
    batchCode?: string | null;
  }>;
  adminOrderUrl: string;
}

const MANAGER_STAGE_COPY: Record<
  OrderManagerEventStage,
  { tag: string; heading: string; subtitle: string; tone: 'forest' | 'terracotta'; cta: string }
> = {
  NEW_ORDER_PENDING_UPI: {
    tag: 'New Order · UPI Pending',
    heading: 'New Order Received (Awaiting UPI)',
    subtitle: 'Stock is reserved for 24h. Watch for UPI payment / UTR submission.',
    tone: 'terracotta',
    cta: 'Open Order in Admin',
  },
  MANUAL_UTR_SUBMITTED: {
    tag: 'Action Required · Verify UTR',
    heading: 'Customer Submitted UPI UTR Reference',
    subtitle: 'Verify the UTR against your bank/UPI statement and confirm payment in Admin.',
    tone: 'terracotta',
    cta: 'Verify Payment in Admin',
  },
  PAYMENT_CONFIRMED: {
    tag: 'Order Paid · Ready to Pack',
    heading: 'Payment Confirmed — Prepare for Dispatch',
    subtitle: 'Order is PAID and invoice has been issued. Proceed with packing & dispatch.',
    tone: 'forest',
    cta: 'Pack & Dispatch Order',
  },
  VENDOR_READY_TO_SHIP: {
    tag: 'Vendor Packed · Ready for Pickup',
    heading: 'Village Producer Marked Batch Ready to Ship',
    subtitle: 'Coordinate hub pickup or courier dispatch and record AWB in Admin.',
    tone: 'forest',
    cta: 'Dispatch Order in Admin',
  },
  ORDER_SHIPPED: {
    tag: 'Order Shipped',
    heading: 'Order Dispatched to Customer',
    subtitle: 'Shipment tracking is live on the storefront tracker.',
    tone: 'forest',
    cta: 'View Shipment in Admin',
  },
  ORDER_DELIVERED: {
    tag: 'Order Delivered',
    heading: 'Order Marked Delivered',
    subtitle: 'Delivery confirmed. Domestic vendor settlement clock (48h) is now active.',
    tone: 'forest',
    cta: 'View Order in Admin',
  },
  SHIPMENT_EXCEPTION: {
    tag: 'Action Required · NDR / RTO',
    heading: 'Delivery Exception (NDR / RTO) Reported',
    subtitle: 'Contact the customer or courier urgently to rescue perishable food parcels.',
    tone: 'terracotta',
    cta: 'Inspect Shipment in Admin',
  },
  ORDER_CANCELLED: {
    tag: 'Order Cancelled / Expired',
    heading: 'Unpaid Order Cancelled & Stock Released',
    subtitle: 'Held inventory batches and any held wallet credits have been restored.',
    tone: 'terracotta',
    cta: 'View Order in Admin',
  },
  ORDER_REFUNDED: {
    tag: 'Refund Processed',
    heading: 'Order Refund Completed',
    subtitle: 'Refund and GST Credit Note have been recorded.',
    tone: 'terracotta',
    cta: 'View Order in Admin',
  },
};

export function renderOrderManagerUpdateEmail(data: OrderManagerUpdateEmailData): string {
  const baseCopy = MANAGER_STAGE_COPY[data.stage];
  const copy =
    data.stage === 'MANUAL_UTR_SUBMITTED' && !data.paymentRef
      ? {
          ...baseCopy,
          tag: 'Action Required · Verify UPI',
          heading: 'Customer Clicked "I Have Paid" (UPI)',
          subtitle:
            'Check your bank/UPI app for the matching amount and confirm payment in Admin.',
        }
      : baseCopy;

  const metaRows: Array<{ label: string; valueHtml: string }> = [
    {
      label: 'Order Number',
      valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.orderNumber)}</strong>${data.isExport ? ' · <span style="color:#A65A38;font-weight:700;">EXPORT</span>' : ''}`,
    },
    {
      label: 'Customer',
      valueHtml: `<strong>${escapeHtml(data.customerName)}</strong> · <span style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.customerPhone)}</span>${data.customerEmail ? `<br /><span style="font-size:12px;color:${FRF_MAIL_COLORS.mutedText};">${escapeHtml(data.customerEmail)}</span>` : ''}`,
    },
    {
      label: 'Destination',
      valueHtml: escapeHtml(data.destinationSummary),
    },
    {
      label: 'Order Total',
      valueHtml: `<strong>${formatInrFromPaise(data.grandTotalPaise)}</strong>${data.amountDuePaise && data.amountDuePaise > 0 && data.paymentStatus === 'PENDING' ? ` (Due: <strong>${formatInrFromPaise(data.amountDuePaise)}</strong>)` : ''}`,
    },
    {
      label: 'Status',
      valueHtml: `Payment: <strong>${escapeHtml(data.paymentStatus)}</strong> · Fulfillment: <strong>${escapeHtml(data.fulfillmentStatus)}</strong>`,
    },
    ...(data.paymentMethod || data.paymentRef
      ? [
          {
            label: 'Payment Ref',
            valueHtml: `${data.paymentMethod ? `<strong>${escapeHtml(data.paymentMethod)}</strong>` : ''}${data.paymentMethod && data.paymentRef ? ' · ' : ''}${data.paymentRef ? `<span style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.paymentRef)}</span>` : ''}`,
          },
        ]
      : []),
    ...(data.invoiceNumber
      ? [
          {
            label: 'Invoice #',
            valueHtml: `<span style="font-family:${FRF_MAIL_FONTS.mono};font-weight:600;">${escapeHtml(data.invoiceNumber)}</span>`,
          },
        ]
      : []),
    ...(data.refundAmountPaise && data.refundAmountPaise > 0
      ? [
          {
            label: 'Refunded',
            valueHtml: `<strong>${formatInrFromPaise(data.refundAmountPaise)}</strong>${data.creditNoteNumber ? ` · Credit Note <span style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.creditNoteNumber)}</span>` : ''}`,
          },
        ]
      : []),
    ...(data.courierName || data.awbCode
      ? [
          {
            label: 'Shipment',
            valueHtml: `${data.courierName ? `<strong>${escapeHtml(data.courierName)}</strong>` : ''}${data.courierName && data.awbCode ? ' · ' : ''}${data.awbCode ? `<span style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.awbCode)}</span>` : ''}`,
          },
        ]
      : []),
    ...(data.vendorSummary
      ? [{ label: 'Village Producer(s)', valueHtml: escapeHtml(data.vendorSummary) }]
      : []),
  ];

  const itemsTable =
    data.items.length > 0
      ? renderMailTable({
          columns: [
            { label: 'Item & Producer', align: 'left' },
            { label: 'Qty', align: 'right', width: '48px' },
            { label: 'Line Total', align: 'right', width: '96px' },
          ],
          rows: data.items.map((item) => ({
            cells: [
              `<strong style="color:${FRF_MAIL_COLORS.forest};">${escapeHtml(item.title)}</strong> <span style="font-size:12px;color:${FRF_MAIL_COLORS.mutedText};">(${escapeHtml(item.variant)})</span>${item.vendorName || item.batchCode ? `<br /><span style="font-size:11px;color:${FRF_MAIL_COLORS.mutedText};">${[item.vendorName, item.batchCode ? `Batch ${item.batchCode}` : ''].filter((v): v is string => Boolean(v)).map(escapeHtml).join(' · ')}</span>` : ''}`,
              String(item.quantity),
              `<strong>${formatInrFromPaise(item.lineTotalPaise)}</strong>`,
            ],
          })),
        })
      : '';

  const alertNoteBlock = data.alertNote
    ? renderMailPanel(
        `<strong>Important Note:</strong> ${escapeHtml(data.alertNote)}`,
        { tone: 'terracotta', marginPx: '14px 0 0 0' },
      )
    : '';

  const mtoNotice = data.hasMadeToOrder
    ? renderMailPanel(
        `<strong>Made-to-Order Fresh Harvest:</strong> This order contains fresh made-to-order items. Record or confirm the harvest batch before dispatch.`,
        { tone: 'terracotta', marginPx: '14px 0 0 0' },
      )
    : '';

  const bodyHtml = [
    renderMailHeading(copy.heading, { subtitle: copy.subtitle }),
    renderMailPanel(renderMailKeyValueList(metaRows), { tone: copy.tone }),
    alertNoteBlock,
    mtoNotice,
    itemsTable,
    renderMailButton({
      label: copy.cta,
      href: data.adminOrderUrl,
      variant: 'primary',
    }),
  ].join('\n');

  return renderEmailLayout({
    title: `[${copy.tag}] ${data.orderNumber} — First Rain Farms`,
    preheader: `${copy.heading}: ${data.orderNumber} (${data.customerName} · ${formatInrFromPaise(data.grandTotalPaise)})`,
    headerTag: copy.tag,
    bodyHtml,
    subcopyHtml:
      'Sent automatically to First Rain Farms order management team based on Admin RBAC permissions & Store Settings.',
  });
}

export interface VendorOrderAlertEmailData {
  stage: 'PAID_READY_TO_PREPARE' | 'DELIVERED';
  vendorBusinessName: string;
  subOrderNumber: string;
  orderNumber: string;
  fulfillmentMode: string;
  isExport: boolean;
  items: Array<{
    title: string;
    variant: string;
    quantity: number;
    batchCode?: string | null;
    isMadeToOrder?: boolean;
    dispatchBy?: string | null;
  }>;
  vendorOrderUrl: string;
  supportEmail?: string;
}

export function renderVendorOrderAlertEmail(data: VendorOrderAlertEmailData): string {
  const isDelivered = data.stage === 'DELIVERED';
  const metaRows: Array<{ label: string; valueHtml: string }> = [
    {
      label: 'Producer',
      valueHtml: `<strong>${escapeHtml(data.vendorBusinessName)}</strong>`,
    },
    {
      label: 'Sub-Order #',
      valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.subOrderNumber)}</strong>`,
    },
    {
      label: 'Fulfillment Mode',
      valueHtml: escapeHtml(data.fulfillmentMode.replace(/_/g, ' ')) + (data.isExport ? ' (Weekly Export Hub)' : ''),
    },
  ];

  const itemsTable =
    data.items.length > 0
      ? renderMailTable({
          columns: [
            { label: 'Your Farm Product', align: 'left' },
            { label: 'Qty', align: 'right', width: '56px' },
          ],
          rows: data.items.map((item) => ({
            cells: [
              `<strong style="color:${FRF_MAIL_COLORS.forest};">${escapeHtml(item.title)}</strong> <span style="font-size:12px;color:${FRF_MAIL_COLORS.mutedText};">(${escapeHtml(item.variant)})</span>${item.batchCode ? `<br /><span style="font-size:11px;color:${FRF_MAIL_COLORS.mutedText};">Batch: ${escapeHtml(item.batchCode)}</span>` : item.isMadeToOrder ? `<br /><span style="font-size:11px;color:${FRF_MAIL_COLORS.terracotta};">Fresh Made-to-Order${item.dispatchBy ? ` · Dispatch by ${escapeHtml(item.dispatchBy)}` : ''}</span>` : ''}`,
              String(item.quantity),
            ],
          })),
        })
      : '';

  const bodyHtml = [
    renderMailHeading(
      isDelivered
        ? `Harvest Order Delivered (${data.subOrderNumber})`
        : `New Paid Harvest Order (${data.subOrderNumber})`,
      {
        subtitle: isDelivered
          ? 'Your customer received their harvest order.'
          : 'A customer has paid for your village products — please prepare the batch.',
      },
    ),
    renderMailParagraph(
      isDelivered
        ? `Sub-order <strong>${escapeHtml(data.subOrderNumber)}</strong> has been delivered. ${data.isExport ? 'Export orders settle upon Hub QC confirmation.' : 'Your payout ledger credit becomes eligible 48 hours after delivery.'}`
        : `Payment is confirmed for sub-order <strong>${escapeHtml(data.subOrderNumber)}</strong>. Please open your Vendor Portal to record any fresh harvest batch and mark the order ready for pickup or hub consolidation.`,
    ),
    renderMailPanel(renderMailKeyValueList(metaRows), { tone: 'forest' }),
    itemsTable,
    renderMailButton({
      label: 'Open in Vendor Portal',
      href: data.vendorOrderUrl,
      variant: 'primary',
    }),
    renderMailSignoff('Warm regards,', 'First Rain Farms Partner Support'),
  ].join('\n');

  const subcopyHtml = data.supportEmail
    ? `Questions about packing or pickup? Contact us at <a href="mailto:${escapeHtml(data.supportEmail)}" style="color:${FRF_MAIL_COLORS.terracotta};">${escapeHtml(data.supportEmail)}</a>.`
    : 'First Rain Farms Vendor Portal notification.';

  return renderEmailLayout({
    title: `${isDelivered ? 'Order Delivered' : 'New Paid Order'} (${data.subOrderNumber}) — First Rain Farms`,
    preheader: `${data.vendorBusinessName}: ${isDelivered ? 'Delivered' : 'New paid order'} ${data.subOrderNumber}.`,
    headerTag: isDelivered ? 'Vendor · Delivered' : 'Vendor · New Order',
    bodyHtml,
    subcopyHtml,
  });
}

export interface OrderCancelledEmailData {
  orderNumber: string;
  customerName: string;
  reason: string;
  walletReversedPaise?: number;
  shopUrl: string;
  supportEmail?: string;
}

export function renderOrderCancelledEmail(data: OrderCancelledEmailData): string {
  const metaRows: Array<{ label: string; valueHtml: string }> = [
    {
      label: 'Order Number',
      valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.orderNumber)}</strong>`,
    },
    {
      label: 'Reason',
      valueHtml: escapeHtml(data.reason),
    },
    ...(data.walletReversedPaise && data.walletReversedPaise > 0
      ? [
          {
            label: 'Wallet Credit Restored',
            valueHtml: `<strong>${formatInrFromPaise(data.walletReversedPaise)}</strong> (available immediately)`,
          },
        ]
      : []),
  ];

  const bodyHtml = [
    renderMailHeading(`Namaste ${data.customerName},`, {
      subtitle: 'Your unpaid order has been cancelled.',
    }),
    renderMailParagraph(
      `Your order <strong>${escapeHtml(data.orderNumber)}</strong> has been cancelled before payment was completed. If you already transferred payment via UPI, please reply to this email with your 12-digit UTR reference and our team will assist you right away.`,
    ),
    renderMailPanel(renderMailKeyValueList(metaRows), { tone: 'terracotta' }),
    renderMailButton({
      label: 'Return to First Rain Farms',
      href: data.shopUrl,
      variant: 'primary',
    }),
    renderMailSignoff('Warm regards,', 'The First Rain Farms Team'),
  ].join('\n');

  const subcopyHtml = data.supportEmail
    ? `Already paid for this order? Send your UTR to <a href="mailto:${escapeHtml(data.supportEmail)}" style="color:${FRF_MAIL_COLORS.terracotta};">${escapeHtml(data.supportEmail)}</a> so we can confirm or refund immediately.`
    : undefined;

  return renderEmailLayout({
    title: `Order Cancelled (${data.orderNumber}) — First Rain Farms`,
    preheader: `Your First Rain Farms order ${data.orderNumber} was cancelled (${data.reason}).`,
    headerTag: 'Order Cancelled',
    bodyHtml,
    subcopyHtml,
  });
}

export interface StaffInvitationEmailData {
  email: string;
  roleLabel: string;
  isVendor: boolean;
  vendorName?: string | null;
  permissionCount: number;
  invitedByName: string;
  expiresAtIso: string;
  acceptUrl: string;
  supportEmail?: string;
}

export function renderStaffInvitationEmail(data: StaffInvitationEmailData): string {
  const consoleLabel = data.isVendor ? 'Vendor Console' : 'Admin & Staff Console';
  const metaRows: Array<{ label: string; valueHtml: string }> = [
    {
      label: 'Invited Google Email',
      valueHtml: `<strong style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.email)}</strong>`,
    },
    {
      label: 'Role',
      valueHtml: `<strong>${escapeHtml(data.roleLabel)}</strong> (${data.permissionCount} permission${data.permissionCount === 1 ? '' : 's'})`,
    },
    ...(data.vendorName
      ? [
          {
            label: 'Farm / Producer',
            valueHtml: `<strong>${escapeHtml(data.vendorName)}</strong>`,
          },
        ]
      : []),
    {
      label: 'Invited By',
      valueHtml: escapeHtml(data.invitedByName),
    },
    {
      label: 'Valid Until',
      valueHtml: `<span style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.expiresAtIso)}</span>`,
    },
  ];

  const bodyHtml = [
    renderMailHeading(
      data.isVendor
        ? 'You’re invited to the First Rain Farms Producer Portal'
        : 'You’re invited to join First Rain Farms',
      {
        subtitle: `${data.invitedByName} invited you to access the ${consoleLabel}.`,
      },
    ),
    renderMailParagraph(
      `Your <strong>${escapeHtml(data.roleLabel)}</strong> invitation is ready. Click the button below and select <strong>Continue with Google</strong> using <strong>${escapeHtml(data.email)}</strong> to activate your access automatically.`,
    ),
    renderMailPanel(renderMailKeyValueList(metaRows), { tone: 'forest' }),
    renderMailButton({
      label: 'Sign In with Google & Activate',
      href: data.acceptUrl,
      variant: 'primary',
    }),
    renderMailPanel(
      `<p style="margin:0;font-size:13px;line-height:1.6;color:${FRF_MAIL_COLORS.bodyText};"><strong>Important:</strong> Team and village producer accounts require <strong>Google sign-in</strong>. Please do not use Email OTP or Phone OTP — choose <strong>Continue with Google</strong> with <span style="font-family:${FRF_MAIL_FONTS.mono};">${escapeHtml(data.email)}</span>.</p>`,
      { tone: 'terracotta' },
    ),
    renderMailSignoff('Warm regards,', 'The First Rain Farms Team'),
  ].join('\n');

  const subcopyHtml = [
    `If you're having trouble clicking the button, copy and paste this URL into your browser: <a href="${escapeHtml(data.acceptUrl)}" style="color:${FRF_MAIL_COLORS.terracotta};word-break:break-all;">${escapeHtml(data.acceptUrl)}</a>`,
    data.supportEmail
      ? `<br />Need help getting set up? Reply to <a href="mailto:${escapeHtml(data.supportEmail)}" style="color:${FRF_MAIL_COLORS.terracotta};">${escapeHtml(data.supportEmail)}</a>.`
      : '',
  ].join('');

  return renderEmailLayout({
    title: `Invitation to First Rain Farms (${data.roleLabel})`,
    preheader: `${data.invitedByName} invited you to First Rain Farms as ${data.roleLabel}. Sign in with Google to activate.`,
    headerTag: data.isVendor ? 'Producer Invite' : 'Team Invitation',
    bodyHtml,
    subcopyHtml,
  });
}
