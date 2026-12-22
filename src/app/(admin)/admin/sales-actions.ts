'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { schema } from '@/lib/db';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';

const resolveClaimSchema = z.object({
  claim_id: z.string().uuid(),
  status: z.enum(['UNDER_REVIEW', 'APPROVED_REFUND', 'APPROVED_REPLACEMENT', 'APPROVED_WALLET', 'REJECTED', 'CLOSED']),
  fault_party: z.enum(['VENDOR', 'COURIER', 'HUB', 'CUSTOMER']).optional().nullable(),
  refund_amount_rupees: z.coerce.number().min(0).optional(),
  resolution_note: z.string().trim().min(3).max(500),
});

export async function resolveClaimAction(formData: FormData) {
  const claimId = String(formData.get('claim_id') ?? '');
  const faultRaw = String(formData.get('fault_party') ?? '').trim();
  const refundRaw = String(formData.get('refund_amount_rupees') ?? '').trim();

  const result = await executeGuardedMutation({
    permission: 'claims:resolve',
    schema: resolveClaimSchema,
    rawInput: {
      claim_id: claimId,
      status: formData.get('status'),
      fault_party: faultRaw || null,
      refund_amount_rupees: refundRaw ? Number(refundRaw) : 0,
      resolution_note: formData.get('resolution_note'),
    },
    handler: async ({ tx, input, session }) => {
      const [claim] = await tx
        .select()
        .from(schema.claims)
        .where(eq(schema.claims.id, input.claim_id))
        .limit(1);
      if (!claim) throw new Error('CLAIM_NOT_FOUND');

      const refundPaise = Math.round((input.refund_amount_rupees ?? 0) * 100);
      const resolutionType =
        input.status === 'APPROVED_WALLET'
          ? 'WALLET'
          : input.status === 'APPROVED_REPLACEMENT'
            ? 'REPLACEMENT'
            : input.status === 'APPROVED_REFUND'
              ? 'RAZORPAY_REFUND'
              : null;

      await tx
        .update(schema.claims)
        .set({
          status: input.status,
          resolutionType,
          faultParty: input.fault_party ?? null,
          refundAmountPaise: refundPaise > 0 ? refundPaise : claim.refundAmountPaise,
          resolutionNote: input.resolution_note,
          resolvedBy: session.user.id,
          resolvedAt: new Date(),
        })
        .where(eq(schema.claims.id, claim.id));

      // Mirror claim state onto orders & vendor_orders
      const orderClaimStatus =
        input.status === 'APPROVED_WALLET' ? 'APPROVED_REFUND' : input.status;
      await tx
        .update(schema.orders)
        .set({ returnClaimStatus: orderClaimStatus })
        .where(eq(schema.orders.id, claim.orderId));
      await tx
        .update(schema.vendorOrders)
        .set({ returnClaimStatus: orderClaimStatus })
        .where(eq(schema.vendorOrders.id, claim.vendorOrderId));

      // If approved as wallet credit and user exists, append immutable CLAIM_CREDIT entry
      if (input.status === 'APPROVED_WALLET' && refundPaise > 0 && claim.userId) {
        await tx.insert(schema.customerWalletEntries).values({
          userId: claim.userId,
          entryType: 'CLAIM_CREDIT',
          amountPaise: refundPaise,
          referenceType: 'CLAIM',
          referenceId: claim.id,
          createdBy: session.user.id,
        });
      }

      return {
        data: { claimId: claim.id, status: input.status },
        audit: {
          action: 'CLAIM_RESOLVED',
          entityType: 'CLAIM',
          entityId: claim.id,
          before: { status: claim.status },
          after: {
            status: input.status,
            fault_party: input.fault_party ?? null,
            refund_paise: refundPaise,
            note: input.resolution_note,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/admin/returns');
    revalidatePath(`/admin/returns/${claimId}`);
    revalidatePath('/staff/support');
    redirect(`/admin/returns/${claimId}`);
  }
}
