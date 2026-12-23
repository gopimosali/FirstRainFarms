import { eq, gte, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { schema } from '@/lib/db';

/**
 * FSSAI fields shared by vendor create/update forms. Primary producers selling their own
 * unprocessed fresh farm produce can be marked exempt; everyone else needs license + expiry.
 */
export const vendorFssaiFields = {
  fssai_exempt: z.boolean().default(false),
  fssai_license_no: z.string().trim().min(5).max(30).optional(),
  fssai_expires_at: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
};

type VendorFssaiInput = {
  fssai_exempt: boolean;
  fssai_license_no?: string;
  fssai_expires_at?: string;
};

export function refineVendorFssai(input: VendorFssaiInput, ctx: z.RefinementCtx) {
  if (input.fssai_exempt) return;
  if (!input.fssai_license_no) {
    ctx.addIssue({
      code: 'custom',
      path: ['fssai_license_no'],
      message: 'Enter the FSSAI license number, or mark the vendor as FSSAI exempt.',
    });
  }
  if (!input.fssai_expires_at) {
    ctx.addIssue({
      code: 'custom',
      path: ['fssai_expires_at'],
      message: 'Enter the FSSAI expiry date, or mark the vendor as FSSAI exempt.',
    });
  }
}

export function readVendorFssaiFormFields(formData: FormData) {
  const optional = (key: string) => String(formData.get(key) ?? '').trim() || undefined;
  return {
    fssai_exempt: formData.get('fssai_exempt') === 'on',
    fssai_license_no: optional('fssai_license_no'),
    fssai_expires_at: optional('fssai_expires_at'),
  };
}

/** Exempt vendors keep license fields empty so stale data can't masquerade as a license. */
export function toVendorFssaiColumns(input: VendorFssaiInput) {
  return {
    fssaiExempt: input.fssai_exempt,
    fssaiLicenseNo: input.fssai_exempt ? null : (input.fssai_license_no ?? null),
    fssaiExpiresAt: input.fssai_exempt ? null : (input.fssai_expires_at ?? null),
  };
}

/** Storefront/checkout gate: exempt vendors pass; others need an unexpired FSSAI date. */
export function vendorFssaiCompliantSql(todayIst: string): SQL {
  return or(eq(schema.vendors.fssaiExempt, true), gte(schema.vendors.fssaiExpiresAt, todayIst))!;
}

export function isVendorFssaiCompliant(
  vendor: { fssaiExempt: boolean; fssaiExpiresAt: string | null },
  todayIst: string,
): boolean {
  return vendor.fssaiExempt || (vendor.fssaiExpiresAt !== null && vendor.fssaiExpiresAt >= todayIst);
}

export function describeVendorFssai(vendor: {
  fssaiExempt: boolean;
  fssaiLicenseNo: string | null;
}): string {
  return vendor.fssaiExempt
    ? 'FSSAI exempt (primary producer)'
    : (vendor.fssaiLicenseNo ?? 'FSSAI pending');
}
