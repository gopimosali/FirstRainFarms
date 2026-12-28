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

export function renderOrderDeliveredEmail(data: {
  orderNumber: string;
  customerName: string;
  trackUrl: string;
  supportEmail?: string;
}): string {
  const bodyHtml = [
    renderMailHeading(`Namaste ${data.customerName},`, {
      subtitle: 'Your village harvest has arrived.',
    }),
    renderMailParagraph(
      `Your First Rain Farms order <strong>${escapeHtml(data.orderNumber)}</strong> has been delivered. We hope these authentic, thoughtfully sourced foods bring warmth and traditional village goodness to your kitchen.`,
    ),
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
    title: `Delivered (${data.orderNumber}) — First Rain Farms`,
    preheader: `Your First Rain Farms order ${data.orderNumber} has been delivered.`,
    headerTag: 'Order Delivered',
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
