import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  isVendorFssaiCompliant,
  refineVendorFssai,
  toVendorFssaiColumns,
  vendorFssaiFields,
} from './fssai';

const fssaiSchema = z.object(vendorFssaiFields).superRefine(refineVendorFssai);

describe('vendor FSSAI exemption', () => {
  it('requires license number and expiry unless the vendor is exempt', () => {
    const result = fssaiSchema.safeParse({ fssai_exempt: false });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toEqual([
      'fssai_license_no',
      'fssai_expires_at',
    ]);

    expect(fssaiSchema.safeParse({ fssai_exempt: true }).success).toBe(true);
    expect(
      fssaiSchema.safeParse({
        fssai_exempt: false,
        fssai_license_no: '10126000001001',
        fssai_expires_at: '2028-12-31',
      }).success,
    ).toBe(true);
  });

  it('clears stale license data when a vendor is marked exempt', () => {
    expect(
      toVendorFssaiColumns({
        fssai_exempt: true,
        fssai_license_no: '10126000001001',
        fssai_expires_at: '2028-12-31',
      }),
    ).toEqual({ fssaiExempt: true, fssaiLicenseNo: null, fssaiExpiresAt: null });
  });

  it('gates expired or missing FSSAI but never exempt primary producers', () => {
    const today = '2026-12-22';
    expect(isVendorFssaiCompliant({ fssaiExempt: true, fssaiExpiresAt: null }, today)).toBe(true);
    expect(isVendorFssaiCompliant({ fssaiExempt: false, fssaiExpiresAt: null }, today)).toBe(false);
    expect(isVendorFssaiCompliant({ fssaiExempt: false, fssaiExpiresAt: '2026-12-21' }, today)).toBe(
      false,
    );
    expect(isVendorFssaiCompliant({ fssaiExempt: false, fssaiExpiresAt: today }, today)).toBe(true);
  });
});
