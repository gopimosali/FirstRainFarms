import { z } from 'zod';

/**
 * First Rain Farms holds the platform-level FSSAI license (configured in /admin/settings).
 * Village farmers and farmer groups supplying harvests to First Rain Farms do not need
 * their own FSSAI license — these fields remain strictly optional for rare licensed FPOs
 * or third-party co-packers.
 */
export const vendorOptionalFssaiFields = {
  fssai_license_no: z.string().trim().min(5).max(30).optional(),
  fssai_expires_at: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter date in YYYY-MM-DD format')
    .optional(),
};

export interface VendorOptionalFssaiInput {
  fssai_license_no?: string;
  fssai_expires_at?: string;
}

export function readVendorFssaiFormFields(formData: FormData): VendorOptionalFssaiInput {
  const optional = (key: string) => String(formData.get(key) ?? '').trim() || undefined;
  return {
    fssai_license_no: optional('fssai_license_no'),
    fssai_expires_at: optional('fssai_expires_at'),
  };
}

export function toVendorFssaiColumns(input: VendorOptionalFssaiInput) {
  return {
    fssaiLicenseNo: input.fssai_license_no ?? null,
    fssaiExpiresAt: input.fssai_expires_at ?? null,
  };
}

/**
 * Resolves the FSSAI license number displayed on a product page or QR batch certificate:
 * 1. Explicit product-level override (e.g., co-packed or secondary hub item)
 * 2. First Rain Farms platform-level FSSAI license (configured in /admin/settings)
 * 3. Optional producer-level license (if a licensed FPO/mill entered one)
 * 4. null (hide FSSAI line cleanly until FRF enters its real license)
 */
export function resolveProductFssaiLicenseNo(input: {
  productFssaiLicenseNo?: string | null;
  platformFssaiLicenseNo?: string | null;
  vendorFssaiLicenseNo?: string | null;
}): string | null {
  return (
    input.productFssaiLicenseNo?.trim() ||
    input.platformFssaiLicenseNo?.trim() ||
    input.vendorFssaiLicenseNo?.trim() ||
    null
  );
}
