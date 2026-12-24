import Image from 'next/image';
import { BRAND_QR_COLORS, buildBrandedQrSvg } from '@/lib/brand/qr';

interface BrandedQrGraphicProps {
  value: string;
  title: string;
  background?: 'cream' | 'white';
  sizeClass?: string;
  showEmblem?: boolean;
  margin?: number;
}

/**
 * Pure, server-safe branded QR graphic rendered as an inline Forest Green SVG
 * with an optional centered First Rain Farms circular emblem inside the ECC-H safe cutout.
 */
export function BrandedQrGraphic({
  value,
  title,
  background = 'cream',
  sizeClass = 'h-44 w-44',
  showEmblem = true,
  margin = 3,
}: BrandedQrGraphicProps) {
  const bgHex = background === 'white' ? BRAND_QR_COLORS.white : BRAND_QR_COLORS.cream;
  const qr = buildBrandedQrSvg(value, {
    background: bgHex,
    foreground: BRAND_QR_COLORS.forest,
    reserveCenterEmblem: showEmblem,
    margin,
    title,
  });

  // Emblem diameter as % of full viewBox (including quiet zone)
  const emblemPct = showEmblem
    ? ((qr.moduleCount * qr.emblemRatio) / qr.viewBoxSize) * 100
    : 0;

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-xl border border-frf-forest/12 ${sizeClass}`}
      style={{ backgroundColor: bgHex }}
    >
      <div
        className="h-full w-full [&>svg]:h-full [&>svg]:w-full"
        // Safe: buildBrandedQrSvg generates deterministic XML from QRCode.create with escaped attributes
        dangerouslySetInnerHTML={{ __html: qr.svg }}
      />
      {showEmblem && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full shadow-2xs"
          style={{
            width: `${emblemPct.toFixed(2)}%`,
            height: `${emblemPct.toFixed(2)}%`,
            backgroundColor: bgHex,
            padding: '2%',
          }}
        >
          <Image
            src="/brand/logos/logo-circular-icon.webp"
            alt=""
            width={64}
            height={64}
            className="h-full w-full rounded-full object-contain"
          />
        </div>
      )}
    </div>
  );
}
