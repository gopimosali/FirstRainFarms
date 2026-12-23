import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  resolveProductFssaiLicenseNo,
  toVendorFssaiColumns,
  vendorOptionalFssaiFields,
} from './fssai';

const optionalFssaiSchema = z.object(vendorOptionalFssaiFields);

describe('FRF-owned FSSAI and optional producer FSSAI', () => {
  it('allows village farmers and producer groups with no FSSAI fields', () => {
    expect(optionalFssaiSchema.safeParse({}).success).toBe(true);
    expect(toVendorFssaiColumns({})).toEqual({
      fssaiLicenseNo: null,
      fssaiExpiresAt: null,
    });
  });

  it('still accepts optional FSSAI details when a licensed FPO or co-packer has one', () => {
    const parsed = optionalFssaiSchema.safeParse({
      fssai_license_no: '10126000001001',
      fssai_expires_at: '2028-12-31',
    });
    expect(parsed.success).toBe(true);
    expect(
      toVendorFssaiColumns({
        fssai_license_no: '10126000001001',
        fssai_expires_at: '2028-12-31',
      }),
    ).toEqual({
      fssaiLicenseNo: '10126000001001',
      fssaiExpiresAt: '2028-12-31',
    });
  });

  it('resolves displayed FSSAI in priority: product override -> FRF platform -> optional vendor -> null', () => {
    expect(
      resolveProductFssaiLicenseNo({
        productFssaiLicenseNo: '11111111111111',
        platformFssaiLicenseNo: '22222222222222',
        vendorFssaiLicenseNo: '33333333333333',
      }),
    ).toBe('11111111111111');

    expect(
      resolveProductFssaiLicenseNo({
        productFssaiLicenseNo: null,
        platformFssaiLicenseNo: '22222222222222',
        vendorFssaiLicenseNo: '33333333333333',
      }),
    ).toBe('22222222222222');

    expect(
      resolveProductFssaiLicenseNo({
        productFssaiLicenseNo: '',
        platformFssaiLicenseNo: '',
        vendorFssaiLicenseNo: null,
      }),
    ).toBeNull();
  });
});
