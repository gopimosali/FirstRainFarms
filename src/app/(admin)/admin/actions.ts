'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { z } from 'zod';
import { ROLE_TEMPLATES } from '@/lib/auth/permissions';
import { schema } from '@/lib/db';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';

const approveProductSchema = z.object({
  product_id: z.string().uuid(),
  next_status: z.enum(['APPROVED', 'REJECTED', 'ARCHIVED']),
});

export async function updateProductApprovalAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'products:approve',
    schema: approveProductSchema,
    rawInput: {
      product_id: formData.get('product_id'),
      next_status: formData.get('next_status'),
    },
    handler: async ({ tx, input }) => {
      const [before] = await tx
        .select({ status: schema.products.approvalStatus })
        .from(schema.products)
        .where(eq(schema.products.id, input.product_id))
        .limit(1);
      if (!before) throw new Error('PRODUCT_NOT_FOUND');

      await tx
        .update(schema.products)
        .set({ approvalStatus: input.next_status })
        .where(eq(schema.products.id, input.product_id));

      return {
        data: { productId: input.product_id, status: input.next_status },
        audit: {
          action: 'PRODUCT_APPROVAL_UPDATED',
          entityType: 'PRODUCT',
          entityId: input.product_id,
          before: { approval_status: before.status },
          after: { approval_status: input.next_status },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/catalog');
  }
}

const createInviteSchema = z.object({
  email: z.string().trim().email(),
  template_slug: z
    .string()
    .refine((val) => Object.prototype.hasOwnProperty.call(ROLE_TEMPLATES, val), 'Invalid role template'),
  vendor_id: z.string().uuid().optional().nullable(),
});

export async function createStaffInvitationAction(formData: FormData) {
  const vendorRaw = String(formData.get('vendor_id') ?? '').trim();
  const result = await executeGuardedMutation({
    permission: 'users:manage',
    schema: createInviteSchema,
    rawInput: {
      email: formData.get('email'),
      template_slug: formData.get('template_slug'),
      vendor_id: vendorRaw || null,
    },
    handler: async ({ tx, input, session }) => {
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const [invite] = await tx
        .insert(schema.invitations)
        .values({
          email: input.email.toLowerCase(),
          templateSlug: input.template_slug,
          vendorId: input.vendor_id ?? null,
          invitedBy: session.user.id,
          expiresAt,
        })
        .returning();

      return {
        data: { id: invite!.id },
        audit: {
          action: 'STAFF_INVITATION_CREATED',
          entityType: 'INVITATION',
          entityId: invite!.id,
          after: {
            email: input.email.toLowerCase(),
            template_slug: input.template_slug,
            vendor_id: input.vendor_id ?? null,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/admin/staff');
  }
}
