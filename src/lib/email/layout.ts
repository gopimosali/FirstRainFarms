/**
 * Shared Laravel-style HTML Email & Document Layout System for First Rain Farms.
 *
 * Inspired by Laravel's iconic Markdown Mail / Notification layout:
 * - Warm Textured Cream (#F4EEE1) outer canvas wrapper (table-based for Gmail/Outlook/Apple Mail)
 * - Centered brand header lockup above the card
 * - Crisp elevated white content card (#FFFFFF) with subtle border & Deep Forest (#1E3F32) accent bar
 * - Composable primitives: Heading, Paragraph, Panel, Table, Button, Key-Value list, Subcopy, Signoff
 * - Print-optimized (@media print) so statutory GST/Export invoices reuse the exact same layout seamlessly.
 */

export const FRF_MAIL_COLORS = {
  canvas: '#F4EEE1',
  surface: '#FFFFFF',
  panelBg: '#FAF8F3',
  terracottaPanelBg: '#FDF6F1',
  forest: '#1E3F32',
  bodyText: '#2A4238',
  mutedText: '#5B6F63',
  subtleText: '#768A7E',
  terracotta: '#A65A38',
  sage: '#6E8473',
  ochre: '#C98A4B',
  border: '#E3DCCB',
  hairline: '#EFEADF',
  buttonText: '#F4EEE1',
  successText: '#1F6B45',
} as const;

export const FRF_MAIL_FONTS = {
  heading: "'Libre Baskerville', Georgia, 'Times New Roman', serif",
  accent: "'Lora', Georgia, 'Times New Roman', serif",
  body: "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
} as const;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailLayoutOptions {
  title: string;
  /** Hidden inbox preview text displayed by Gmail/Apple Mail/Outlook next to the subject line. */
  preheader?: string;
  /** Card max width in px: 600 for standard transactional emails, 720 for statutory invoices. */
  maxWidthPx?: number;
  brandName?: string;
  brandTagline?: string;
  brandUrl?: string;
  /** Optional PNG brand icon URL shown inside the Zentrix-inspired framed header badge. */
  brandLogoUrl?: string;
  /** Optional small pill badge shown at the top-right of the header strip inside the card. */
  headerTag?: string;
  /** Optional non-printed top toolbar HTML (e.g., Print / Save PDF bar on invoice preview). */
  topBarHtml?: string;
  /** Main body HTML rendered inside the white Laravel-style card. */
  bodyHtml: string;
  /** Optional Laravel-style hairline-separated subcopy section at the bottom of the white card. */
  subcopyHtml?: string;
  /** Optional footer lines rendered below the white card on the cream canvas. */
  footerLines?: string[];
  /** Extra CSS injected into <style> (e.g., custom print overrides). */
  extraCss?: string;
}

export function renderEmailLayout(options: EmailLayoutOptions): string {
  const maxWidth = options.maxWidthPx ?? 600;
  const brandName = options.brandName ?? 'First Rain Farms';
  const brandUrl = options.brandUrl ?? 'https://FirstRainFarms.com';
  const brandLogoUrl =
    options.brandLogoUrl ?? 'https://cdn.firstrainfarms.com/brand/logo-horizontal-light.png';
  const year = new Date().getFullYear();

  const defaultFooterLines = [
    `&copy; ${year} ${escapeHtml(brandName)}. All rights reserved.`,
    `Direct from Indian Village Farmers &middot; <a href="${escapeHtml(brandUrl)}" style="color:${FRF_MAIL_COLORS.mutedText};text-decoration:none;">FirstRainFarms.com</a>`,
  ];
  const footerLines = options.footerLines ?? defaultFooterLines;

  const preheaderBlock = options.preheader
    ? `<div style="display:none;font-size:1px;color:${FRF_MAIL_COLORS.canvas};line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(options.preheader)}</div>`
    : '';

  const subcopyBlock = options.subcopyHtml
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;border-top:1px solid ${FRF_MAIL_COLORS.hairline};">
        <tr>
          <td style="padding-top:18px;font-family:${FRF_MAIL_FONTS.body};font-size:12px;line-height:1.65;color:${FRF_MAIL_COLORS.mutedText};">
            ${options.subcopyHtml}
          </td>
        </tr>
      </table>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(options.title)}</title>
  <style>
    body, table, td, p, a {
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    table, td {
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    img {
      border: 0;
      outline: none;
      text-decoration: none;
      -ms-interpolation-mode: bicubic;
    }
    body {
      margin: 0 !important;
      padding: 0 !important;
      width: 100% !important;
      background-color: ${FRF_MAIL_COLORS.canvas};
      color: ${FRF_MAIL_COLORS.bodyText};
      font-family: ${FRF_MAIL_FONTS.body};
      -webkit-font-smoothing: antialiased;
    }
    a {
      color: ${FRF_MAIL_COLORS.terracotta};
    }
    .frf-card-pad {
      padding: 32px 36px;
    }
    .frf-table-wrap {
      width: 100%;
      overflow-x: auto;
    }
    @media only screen and (max-width: 640px) {
      .frf-outer-pad {
        padding: 16px 10px !important;
      }
      .frf-card-pad {
        padding: 22px 18px !important;
      }
      .frf-stack-col {
        display: block !important;
        width: 100% !important;
        padding-left: 0 !important;
        padding-right: 0 !important;
        text-align: left !important;
      }
      .frf-stack-gap {
        padding-top: 14px !important;
      }
    }
    @media print {
      body {
        background-color: #FFFFFF !important;
      }
      .frf-no-print {
        display: none !important;
      }
      .frf-outer-wrapper {
        background-color: #FFFFFF !important;
      }
      .frf-outer-pad {
        padding: 0 !important;
      }
      .frf-container {
        max-width: 100% !important;
        width: 100% !important;
      }
      .frf-card {
        border: none !important;
        box-shadow: none !important;
        border-radius: 0 !important;
      }
      .frf-card-pad {
        padding: 14px 18px !important;
      }
      .frf-brand-header {
        padding: 0 0 12px 0 !important;
      }
      .frf-avoid-break {
        break-inside: avoid;
        page-break-inside: avoid;
      }
    }
    ${options.extraCss ?? ''}
  </style>
</head>
<body style="margin:0;padding:0;background-color:${FRF_MAIL_COLORS.canvas};color:${FRF_MAIL_COLORS.bodyText};font-family:${FRF_MAIL_FONTS.body};">
  ${preheaderBlock}
  ${options.topBarHtml ?? ''}
  <table role="presentation" class="frf-outer-wrapper" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:${FRF_MAIL_COLORS.canvas};margin:0;padding:0;">
    <tr>
      <td align="center" class="frf-outer-pad" style="padding:28px 16px 36px 16px;">
        <table role="presentation" class="frf-container" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${maxWidth}px;margin:0 auto;">
          <!-- Clean Centered Horizontal Brand Logo (transparent on cream canvas, no card or subtitle) -->
          <tr>
            <td align="center" class="frf-brand-header" style="padding:8px 0 22px 0;text-align:center;">
              <a href="${escapeHtml(brandUrl)}" style="text-decoration:none;display:inline-block;">
                <img src="${escapeHtml(brandLogoUrl)}" width="220" height="55" alt="${escapeHtml(brandName)}" style="display:block;width:220px;max-width:100%;height:auto;margin:0 auto;border:0;outline:none;text-decoration:none;font-family:${FRF_MAIL_FONTS.heading};font-size:18px;font-weight:700;color:${FRF_MAIL_COLORS.forest};" />
              </a>
            </td>
          </tr>

          <!-- Elevated White Content Card -->
          <tr>
            <td>
              <table role="presentation" class="frf-card" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:${FRF_MAIL_COLORS.surface};border:1px solid ${FRF_MAIL_COLORS.border};border-radius:8px;box-shadow:0 2px 6px rgba(30,63,50,0.06);overflow:hidden;">
                <!-- Brand Forest Accent Bar -->
                <tr>
                  <td style="height:4px;background-color:${FRF_MAIL_COLORS.forest};font-size:0;line-height:0;">&nbsp;</td>
                </tr>
                <tr>
                  <td class="frf-card-pad" style="padding:32px 36px;font-family:${FRF_MAIL_FONTS.body};font-size:14px;line-height:1.6;color:${FRF_MAIL_COLORS.bodyText};">
                    ${
                      options.headerTag
                        ? `<div style="margin-bottom:14px;">
                            <span style="display:inline-block;background-color:${FRF_MAIL_COLORS.canvas};color:${FRF_MAIL_COLORS.forest};border:1px solid ${FRF_MAIL_COLORS.border};border-radius:999px;padding:3px 11px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">
                              ${escapeHtml(options.headerTag)}
                            </span>
                          </div>`
                        : ''
                    }
                    ${options.bodyHtml}
                    ${subcopyBlock}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Centered Laravel-Style Muted Footer -->
          <tr>
            <td align="center" style="padding:22px 16px 4px 16px;text-align:center;font-family:${FRF_MAIL_FONTS.body};font-size:12px;line-height:1.6;color:${FRF_MAIL_COLORS.subtleText};">
              ${footerLines.map((line) => `<p style="margin:2px 0;">${line}</p>`).join('\n')}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderMailHeading(
  text: string,
  options?: { subtitle?: string; marginTopPx?: number },
): string {
  const mt = options?.marginTopPx ?? 0;
  const sub = options?.subtitle
    ? `<p style="margin:6px 0 0 0;font-family:${FRF_MAIL_FONTS.body};font-size:13px;line-height:1.5;color:${FRF_MAIL_COLORS.mutedText};">${escapeHtml(options.subtitle)}</p>`
    : '';
  return `<h1 style="margin:${mt}px 0 0 0;font-family:${FRF_MAIL_FONTS.heading};font-size:20px;line-height:1.35;font-weight:700;color:${FRF_MAIL_COLORS.forest};">${escapeHtml(text)}</h1>${sub}`;
}

export function renderMailParagraph(
  htmlContent: string,
  options?: { muted?: boolean; marginTopPx?: number; marginBottomPx?: number },
): string {
  const color = options?.muted ? FRF_MAIL_COLORS.mutedText : FRF_MAIL_COLORS.bodyText;
  const fontSize = options?.muted ? '13px' : '15px';
  const mt = options?.marginTopPx ?? 14;
  const mb = options?.marginBottomPx ?? 0;
  return `<p style="margin:${mt}px 0 ${mb}px 0;font-family:${FRF_MAIL_FONTS.body};font-size:${fontSize};line-height:1.65;color:${color};">${htmlContent}</p>`;
}

/**
 * Classic Laravel `.panel` callout block: tinted warm background + left vertical accent bar.
 */
export function renderMailPanel(
  innerHtml: string,
  options?: { tone?: 'forest' | 'terracotta' | 'neutral'; marginPx?: string },
): string {
  const tone = options?.tone ?? 'forest';
  const accentColor =
    tone === 'terracotta'
      ? FRF_MAIL_COLORS.terracotta
      : tone === 'neutral'
        ? FRF_MAIL_COLORS.sage
        : FRF_MAIL_COLORS.forest;
  const bgColor =
    tone === 'terracotta' ? FRF_MAIL_COLORS.terracottaPanelBg : FRF_MAIL_COLORS.panelBg;
  const margin = options?.marginPx ?? '20px 0';

  return `<table role="presentation" class="frf-avoid-break" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:${margin};background-color:${bgColor};border:1px solid ${FRF_MAIL_COLORS.hairline};border-left:4px solid ${accentColor};border-radius:0 6px 6px 0;">
    <tr>
      <td style="padding:16px 20px;font-family:${FRF_MAIL_FONTS.body};font-size:13px;line-height:1.6;color:${FRF_MAIL_COLORS.bodyText};">
        ${innerHtml}
      </td>
    </tr>
  </table>`;
}

/**
 * Classic Laravel centered primary action button (table-wrapped for Outlook compatibility).
 */
export function renderMailButton(input: {
  label: string;
  href: string;
  variant?: 'primary' | 'terracotta';
}): string {
  const bg = input.variant === 'terracotta' ? FRF_MAIL_COLORS.terracotta : FRF_MAIL_COLORS.forest;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:24px 0;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td align="center" style="border-radius:6px;background-color:${bg};">
              <a href="${escapeHtml(input.href)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 26px;font-family:${FRF_MAIL_FONTS.body};font-size:14px;font-weight:600;color:${FRF_MAIL_COLORS.buttonText};text-decoration:none;border-radius:6px;letter-spacing:0.01em;">
                ${escapeHtml(input.label)}
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`;
}

/**
 * Clean 2-column key-value list ideal for inside Laravel panels (order meta, sender info, etc.).
 */
export function renderMailKeyValueList(
  rows: Array<{ label: string; valueHtml: string }>,
): string {
  if (rows.length === 0) return '';
  const body = rows
    .map(
      (row, idx) => `<tr>
        <td style="padding:${idx === 0 ? '0 12px 6px 0' : '6px 12px 6px 0'};font-size:12px;font-weight:600;color:${FRF_MAIL_COLORS.mutedText};white-space:nowrap;vertical-align:top;width:135px;">
          ${escapeHtml(row.label)}
        </td>
        <td style="padding:${idx === 0 ? '0 0 6px 0' : '6px 0 6px 0'};font-size:13px;color:${FRF_MAIL_COLORS.forest};vertical-align:top;">
          ${row.valueHtml}
        </td>
      </tr>`,
    )
    .join('\n');

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
    ${body}
  </table>`;
}

export interface MailTableColumn {
  label: string;
  align?: 'left' | 'right' | 'center';
  width?: string;
}

/**
 * Classic Laravel Markdown table: uppercase muted column headers, subtle horizontal hairline dividers,
 * clean cell breathing room, and tabular numerals.
 */
export function renderMailTable(input: {
  columns: MailTableColumn[];
  rows: Array<{
    cells: string[];
    subtleBg?: boolean;
  }>;
}): string {
  const headerCells = input.columns
    .map((col) => {
      const align = col.align ?? 'left';
      const widthStyle = col.width ? `width:${col.width};` : '';
      return `<th align="${align}" style="${widthStyle}padding:10px 8px;text-align:${align};font-family:${FRF_MAIL_FONTS.body};font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${FRF_MAIL_COLORS.mutedText};border-bottom:2px solid ${FRF_MAIL_COLORS.border};white-space:nowrap;">
        ${escapeHtml(col.label)}
      </th>`;
    })
    .join('\n');

  const bodyRows = input.rows
    .map((row) => {
      const bg = row.subtleBg ? `background-color:${FRF_MAIL_COLORS.panelBg};` : '';
      const tds = row.cells
        .map((cellHtml, idx) => {
          const col = input.columns[idx];
          const align = col?.align ?? 'left';
          const numStyle =
            align === 'right'
              ? `font-variant-numeric:tabular-nums;white-space:nowrap;`
              : '';
          return `<td align="${align}" style="${bg}padding:11px 8px;text-align:${align};vertical-align:top;font-family:${FRF_MAIL_FONTS.body};font-size:13px;line-height:1.45;color:${FRF_MAIL_COLORS.bodyText};border-bottom:1px solid ${FRF_MAIL_COLORS.hairline};${numStyle}">
            ${cellHtml}
          </td>`;
        })
        .join('\n');
      return `<tr class="frf-avoid-break">${tds}</tr>`;
    })
    .join('\n');

  return `<div class="frf-table-wrap" style="margin:20px 0 8px 0;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
      <thead>
        <tr>${headerCells}</tr>
      </thead>
      <tbody>
        ${bodyRows}
      </tbody>
    </table>
  </div>`;
}

export function renderMailDivider(): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:20px 0;">
    <tr>
      <td style="border-top:1px solid ${FRF_MAIL_COLORS.hairline};font-size:0;line-height:0;height:1px;">&nbsp;</td>
    </tr>
  </table>`;
}

export function renderMailSignoff(closing = 'Warm regards,', sender = 'The First Rain Farms Team'): string {
  return `<p style="margin:22px 0 0 0;font-family:${FRF_MAIL_FONTS.body};font-size:14px;line-height:1.65;color:${FRF_MAIL_COLORS.bodyText};">
    ${escapeHtml(closing)}<br />
    <strong style="color:${FRF_MAIL_COLORS.forest};">${escapeHtml(sender)}</strong>
  </p>`;
}

/**
 * Prominent centered smart-copyable one-time verification code block (Gmail/Outlook/Apple Mail safe).
 * Renders contiguous digits (no inner spaces) with CSS letter-spacing + `user-select: all`
 * so one click/double-click/mobile tap copies the clean 6-digit code and OS/mail-client
 * OTP autofill banners detect it reliably.
 */
export function renderMailOtpCodeBox(input: {
  code: string;
  caption?: string;
}): string {
  const cleanCode = input.code.trim();
  const captionHtml = input.caption
    ? `<p style="margin:12px 0 0 0;font-family:${FRF_MAIL_FONTS.body};font-size:12px;line-height:1.45;color:${FRF_MAIL_COLORS.mutedText};">${escapeHtml(input.caption)}</p>`
    : '';
  return `<table role="presentation" class="frf-avoid-break" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:22px 0;">
    <tr>
      <td align="center" style="padding:22px 18px;background-color:${FRF_MAIL_COLORS.panelBg};border:1px solid ${FRF_MAIL_COLORS.border};border-top:3px solid ${FRF_MAIL_COLORS.terracotta};border-radius:8px;text-align:center;">
        <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
          <tr>
            <td align="center" style="padding:10px 22px;background-color:${FRF_MAIL_COLORS.surface};border:1px dashed ${FRF_MAIL_COLORS.terracotta};border-radius:6px;">
              <code style="display:inline-block;font-family:${FRF_MAIL_FONTS.mono};font-size:32px;font-weight:700;letter-spacing:0.32em;padding-left:0.32em;color:${FRF_MAIL_COLORS.forest};line-height:1.2;cursor:text;user-select:all;-webkit-user-select:all;-moz-user-select:all;">${escapeHtml(cleanCode)}</code>
            </td>
          </tr>
        </table>
        ${captionHtml}
      </td>
    </tr>
  </table>`;
}
