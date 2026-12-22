'use server';

import { eq, sql } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { schema } from '@/lib/db';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';
import { resolveGstStateCode } from '@/lib/tax/gst';

const createVendorSchema = z.object({
  business_name: z.string().trim().min(3).max(180),
  contact_name: z.string().trim().min(2).max(150),
  contact_email: z.string().trim().email(),
  contact_phone: z.string().trim().min(10).max(20),
  village: z.string().trim().min(2).max(120),
  district: z.string().trim().min(2).max(120),
  state: z.string().trim().min(2).max(100),
  pickup_pincode: z.string().trim().regex(/^\d{6}$/, 'Enter valid 6-digit Indian PIN'),
  fulfillment_mode: z.enum(['VENDOR_DIRECT', 'HUB_CONSOLIDATED', 'LOCAL_DELIVERY']).default('HUB_CONSOLIDATED'),
  tax_model: z.enum(['PRINCIPAL_INVENTORY', 'MARKETPLACE_ECO']).default('PRINCIPAL_INVENTORY'),
  gstin: z.string().trim().max(20).optional(),
  fssai_license_no: z.string().trim().min(5).max(30),
  fssai_expires_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  commission_bps: z.coerce.number().int().min(0).max(5000).default(1500),
  status: z.enum(['PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED']).default('ACTIVE'),
  origin_story_md: z.string().trim().max(3000).optional(),
});

export async function createVendorAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'vendors:manage',
    schema: createVendorSchema,
    rawInput: {
      business_name: formData.get('business_name'),
      contact_name: formData.get('contact_name'),
      contact_email: formData.get('contact_email'),
      contact_phone: formData.get('contact_phone'),
      village: formData.get('village'),
      district: formData.get('district'),
      state: formData.get('state'),
      pickup_pincode: formData.get('pickup_pincode'),
      fulfillment_mode: formData.get('fulfillment_mode') || 'HUB_CONSOLIDATED',
      tax_model: formData.get('tax_model') || 'PRINCIPAL_INVENTORY',
      gstin: String(formData.get('gstin') ?? '').trim() || undefined,
      fssai_license_no: formData.get('fssai_license_no'),
      fssai_expires_at: formData.get('fssai_expires_at'),
      commission_bps: formData.get('commission_bps') || 1500,
      status: formData.get('status') || 'ACTIVE',
      origin_story_md: String(formData.get('origin_story_md') ?? '').trim() || undefined,
    },
    handler: async ({ tx, input }) => {
      const stateCode = resolveGstStateCode(input.state) ?? '37';
      const slugBase = input.business_name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 100);
      const slug = `${slugBase}-${Date.now().toString(36).slice(-4)}`;

      const [vendor] = await tx
        .insert(schema.vendors)
        .values({
          slug,
          businessName: input.business_name,
          contactName: input.contact_name,
          contactEmail: input.contact_email.toLowerCase(),
          contactPhone: input.contact_phone,
          village: input.village,
          district: input.district,
          state: input.state,
          stateCode,
          pickupPincode: input.pickup_pincode,
          pickupAddress: {
            village: input.village,
            district: input.district,
            state: input.state,
            pincode: input.pickup_pincode,
          },
          originStoryMd: input.origin_story_md ?? null,
          fulfillmentMode: input.fulfillment_mode,
          taxModel: input.tax_model,
          gstin: input.gstin ?? null,
          fssaiLicenseNo: input.fssai_license_no,
          fssaiExpiresAt: input.fssai_expires_at,
          fssaiDocR2Key: `kyc/${slug}/fssai-pending.pdf`,
          commissionBps: input.commission_bps,
          status: input.status,
        })
        .returning();

      return {
        data: { id: vendor!.id },
        audit: {
          action: 'VENDOR_REGISTERED',
          entityType: 'VENDOR',
          entityId: vendor!.id,
          after: {
            business_name: input.business_name,
            village: input.village,
            state_code: stateCode,
            commission_bps: input.commission_bps,
            status: input.status,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/vendors');
    redirect(`/admin/vendors/${result.data.id}`);
  }
}

const updateVendorSchema = z.object({
  vendor_id: z.string().uuid(),
  status: z.enum(['PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'ARCHIVED']),
  commission_bps: z.coerce.number().int().min(0).max(5000),
  fulfillment_mode: z.enum(['VENDOR_DIRECT', 'HUB_CONSOLIDATED', 'LOCAL_DELIVERY']),
  fssai_license_no: z.string().trim().min(5).max(30),
  fssai_expires_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  origin_story_md: z.string().trim().max(3000).optional(),
});

export async function updateVendorAction(formData: FormData) {
  const vendorId = String(formData.get('vendor_id') ?? '');
  const result = await executeGuardedMutation({
    permission: 'vendors:manage',
    schema: updateVendorSchema,
    rawInput: {
      vendor_id: vendorId,
      status: formData.get('status'),
      commission_bps: formData.get('commission_bps'),
      fulfillment_mode: formData.get('fulfillment_mode'),
      fssai_license_no: formData.get('fssai_license_no'),
      fssai_expires_at: formData.get('fssai_expires_at'),
      origin_story_md: String(formData.get('origin_story_md') ?? '').trim() || undefined,
    },
    handler: async ({ tx, input }) => {
      const [before] = await tx
        .select({
          status: schema.vendors.status,
          commissionBps: schema.vendors.commissionBps,
          fssaiExpiresAt: schema.vendors.fssaiExpiresAt,
        })
        .from(schema.vendors)
        .where(eq(schema.vendors.id, input.vendor_id))
        .limit(1);
      if (!before) throw new Error('VENDOR_NOT_FOUND');

      await tx
        .update(schema.vendors)
        .set({
          status: input.status,
          commissionBps: input.commission_bps,
          fulfillmentMode: input.fulfillment_mode,
          fssaiLicenseNo: input.fssai_license_no,
          fssaiExpiresAt: input.fssai_expires_at,
          originStoryMd: input.origin_story_md ?? null,
        })
        .where(eq(schema.vendors.id, input.vendor_id));

      return {
        data: { vendorId: input.vendor_id },
        audit: {
          action: 'VENDOR_UPDATED',
          entityType: 'VENDOR',
          entityId: input.vendor_id,
          before,
          after: {
            status: input.status,
            commission_bps: input.commission_bps,
            fssai_expires_at: input.fssai_expires_at,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/vendors');
    revalidatePath(`/admin/vendors/${vendorId}`);
  }
}

const recordPayoutSchema = z.object({
  vendor_id: z.string().uuid(),
  amount_rupees: z.coerce.number().positive(),
  utr_reference: z.string().trim().min(5).max(100),
  note: z.string().trim().max(200).optional(),
});

/**
 * Records a settled UTR vendor payout inside a FOR UPDATE lock on vendors.id (AGENTS.md Invariant #5).
 */
export async function recordVendorPayoutAction(formData: FormData) {
  const vendorId = String(formData.get('vendor_id') ?? '');
  const result = await executeGuardedMutation({
    permission: 'payouts:execute',
    schema: recordPayoutSchema,
    rawInput: {
      vendor_id: vendorId,
      amount_rupees: formData.get('amount_rupees'),
      utr_reference: formData.get('utr_reference'),
      note: String(formData.get('note') ?? '').trim() || undefined,
    },
    handler: async ({ tx, input, session }) => {
      await tx.execute(sql`SELECT id FROM public.vendors WHERE id = ${input.vendor_id} FOR UPDATE`);

      const [bal] = await tx
        .select({
          total: sql<number>`COALESCE(SUM(${schema.vendorLedgerEntries.amountPaise}), 0)::bigint`,
        })
        .from(schema.vendorLedgerEntries)
        .where(eq(schema.vendorLedgerEntries.vendorId, input.vendor_id));

      const amountPaise = Math.round(input.amount_rupees * 100);
      const currentBalance = Number(bal?.total ?? 0);
      if (amountPaise > currentBalance) {
        throw new Error('INSUFFICIENT_PAYABLE_BALANCE: Payout exceeds current vendor ledger balance');
      }

      const [batch] = await tx
        .insert(schema.vendorPayoutBatches)
        .values({
          idempotencyKey: `payout-${input.vendor_id}-${input.utr_reference.toUpperCase()}`,
          vendorId: input.vendor_id,
          totalAmountPaise: amountPaise,
          status: 'PAID',
          utrReference: input.utr_reference.toUpperCase(),
          executedBy: session.user.id,
          paidAt: new Date(),
        })
        .returning();

      await tx.insert(schema.vendorLedgerEntries).values({
        vendorId: input.vendor_id,
        payoutBatchId: batch!.id,
        entryType: 'PAYOUT_SETTLEMENT',
        amountPaise: -amountPaise,
        note: input.note ?? `Bank/UPI UTR ${input.utr_reference.toUpperCase()}`,
        createdBy: session.user.id,
      });

      return {
        data: { batchId: batch!.id },
        audit: {
          action: 'VENDOR_PAYOUT_EXECUTED',
          entityType: 'VENDOR',
          entityId: input.vendor_id,
          after: {
            payout_batch_id: batch!.id,
            amount_paise: amountPaise,
            utr_reference: input.utr_reference.toUpperCase(),
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/admin/vendors');
    revalidatePath(`/admin/vendors/${vendorId}`);
  }
}
