import { describe, expect, it } from 'vitest';
import { BRAND_QR_COLORS, buildBrandedQrSvg } from './qr';

describe('buildBrandedQrSvg', () => {
  it('generates a valid standalone Forest-on-Cream SVG with ECC-H quiet zone', () => {
    const result = buildBrandedQrSvg('https://firstrainfarms.com', {
      title: 'First Rain Farms Website QR',
    });

    expect(result.moduleCount).toBeGreaterThanOrEqual(25);
    expect(result.viewBoxSize).toBe(result.moduleCount + 6);
    expect(result.emblemRatio).toBeGreaterThan(0.15);
    expect(result.emblemRatio).toBeLessThan(0.25);
    expect(result.svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(result.svg).toContain(`fill="${BRAND_QR_COLORS.cream}"`);
    expect(result.svg).toContain(`fill="${BRAND_QR_COLORS.forest}"`);
    expect(result.svg).toContain('<title>First Rain Farms Website QR</title>');
  });

  it('supports pure white print background and no center cutout mode', () => {
    const withCutout = buildBrandedQrSvg('https://firstrainfarms.com/shop', {
      background: BRAND_QR_COLORS.white,
      reserveCenterEmblem: true,
    });
    const withoutCutout = buildBrandedQrSvg('https://firstrainfarms.com/shop', {
      background: BRAND_QR_COLORS.white,
      reserveCenterEmblem: false,
    });

    expect(withoutCutout.emblemRatio).toBe(0);
    expect(withoutCutout.svg.length).toBeGreaterThan(withCutout.svg.length);
    expect(withoutCutout.svg).toContain('fill="#FFFFFF"');
  });

  it('rejects empty values', () => {
    expect(() => buildBrandedQrSvg('   ')).toThrow('QR_VALUE_REQUIRED');
  });
});
