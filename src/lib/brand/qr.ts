import QRCode from 'qrcode';

export interface BrandedQrOptions {
  /** Quiet zone around the QR matrix in module units (recommended >= 3 for print). */
  margin?: number;
  /** Foreground (module) color hex. Defaults to Deep Forest Green #1E3F32. */
  foreground?: string;
  /** Background color hex. Defaults to Textured Cream #F4EEE1. */
  background?: string;
  /** Reserve a clean center circular cutout for the circular First Rain Farms emblem. */
  reserveCenterEmblem?: boolean;
  /** Accessible title embedded inside the SVG. */
  title?: string;
}

export interface BrandedQrData {
  value: string;
  svg: string;
  moduleCount: number;
  viewBoxSize: number;
  emblemRatio: number;
}

export const BRAND_QR_COLORS = {
  forest: '#1E3F32',
  cream: '#F4EEE1',
  white: '#FFFFFF',
  terracotta: '#A65A38',
} as const;

/**
 * Center emblem diameter as a fraction of the QR matrix (excluding quiet zone).
 * At 0.21 with ECC Level H (30% recovery), the cutout clears < 4.5% of modules,
 * preserving > 80% of error-correction headroom for reliable scanning on curved pouches/jars.
 */
const CENTER_EMBLEM_RATIO = 0.21;

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Deterministically builds a crisp, print-ready standalone SVG QR code with ECC Level H
 * and an optional safe center cutout for the First Rain Farms circular emblem.
 * Runs cleanly on both server and client with zero external API calls.
 */
export function buildBrandedQrSvg(value: string, options: BrandedQrOptions = {}): BrandedQrData {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error('QR_VALUE_REQUIRED');
  }

  const margin = Math.max(2, Math.min(8, Math.round(options.margin ?? 3)));
  const foreground = options.foreground ?? BRAND_QR_COLORS.forest;
  const background = options.background ?? BRAND_QR_COLORS.cream;
  const reserveCenterEmblem = options.reserveCenterEmblem ?? true;

  const qr = QRCode.create(trimmed, { errorCorrectionLevel: 'H' });
  const moduleCount = qr.modules.size;
  const viewBoxSize = moduleCount + margin * 2;

  const center = (moduleCount - 1) / 2;
  // Slightly pad cutout radius by 0.45 modules so dark squares never clip the circular badge
  const cutoutRadius = reserveCenterEmblem ? (moduleCount * CENTER_EMBLEM_RATIO) / 2 + 0.45 : 0;
  const cutoutRadiusSq = cutoutRadius * cutoutRadius;

  const pathChunks: string[] = [];

  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      if (!qr.modules.get(row, col)) continue;

      if (reserveCenterEmblem) {
        const dx = col - center;
        const dy = row - center;
        if (dx * dx + dy * dy <= cutoutRadiusSq) continue;
      }

      const x = col + margin;
      const y = row + margin;
      pathChunks.push(`M${x} ${y}h1v1h-1z`);
    }
  }

  const titleMarkup = options.title ? `<title>${escapeXml(options.title)}</title>` : '';
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxSize} ${viewBoxSize}" shape-rendering="crispEdges" role="img" aria-label="${escapeXml(options.title ?? trimmed)}">`,
    titleMarkup,
    `<rect width="${viewBoxSize}" height="${viewBoxSize}" fill="${escapeXml(background)}" />`,
    `<path fill="${escapeXml(foreground)}" d="${pathChunks.join('')}" />`,
    `</svg>`,
  ].join('');

  return {
    value: trimmed,
    svg,
    moduleCount,
    viewBoxSize,
    emblemRatio: reserveCenterEmblem ? CENTER_EMBLEM_RATIO : 0,
  };
}
