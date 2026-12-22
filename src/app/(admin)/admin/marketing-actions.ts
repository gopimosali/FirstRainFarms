'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { schema } from '@/lib/db';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';

const createPromoSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .regex(/^[A-Za-z0-9_-]+$/, 'Code should contain letters, numbers, hyphens, or underscores'),
  type: z.enum(['PERCENT_OFF', 'FLAT_OFF', 'FREE_SHIPPING']),
  value: z.coerce.number().int().min(0),
  min_cart_rupees: z.coerce.number().min(0).default(0),
  max_discount_rupees: z.coerce.number().min(0).optional(),
  usage_limit_total: z.coerce.number().int().min(1).optional(),
  usage_limit_per_user: z.coerce.number().int().min(1).optional(),
  funded_by: z.enum(['PLATFORM', 'VENDOR']).default('PLATFORM'),
  starts_at: z.string().min(10),
  ends_at: z.string().min(10),
});

export async function createPromotionAction(formData: FormData) {
  const maxDiscRaw = String(formData.get('max_discount_rupees') ?? '').trim();
  const totalLimitRaw = String(formData.get('usage_limit_total') ?? '').trim();
  const perUserRaw = String(formData.get('usage_limit_per_user') ?? '').trim();

  const result = await executeGuardedMutation({
    permission: 'promotions:manage',
    schema: createPromoSchema,
    rawInput: {
      code: formData.get('code'),
      type: formData.get('type'),
      value: formData.get('value') || 0,
      min_cart_rupees: formData.get('min_cart_rupees') || 0,
      max_discount_rupees: maxDiscRaw ? Number(maxDiscRaw) : undefined,
      usage_limit_total: totalLimitRaw ? Number(totalLimitRaw) : undefined,
      usage_limit_per_user: perUserRaw ? Number(perUserRaw) : undefined,
      funded_by: formData.get('funded_by') || 'PLATFORM',
      starts_at: formData.get('starts_at'),
      ends_at: formData.get('ends_at'),
    },
    handler: async ({ tx, input }) => {
      // For FLAT_OFF convert rupees -> paise; for PERCENT_OFF keep integer percentage (1-100)
      const storedValue = input.type === 'FLAT_OFF' ? input.value * 100 : input.value;
      const [promo] = await tx
        .insert(schema.promotions)
        .values({
          code: input.code.toUpperCase(),
          type: input.type,
          value: storedValue,
          minCartPaise: Math.round(input.min_cart_rupees * 100),
          maxDiscountPaise: input.max_discount_rupees
            ? Math.round(input.max_discount_rupees * 100)
            : null,
          fundedBy: input.funded_by,
          usageLimitTotal: input.usage_limit_total ?? null,
          usageLimitPerUser: input.usage_limit_per_user ?? null,
          startsAt: new Date(input.starts_at),
          endsAt: new Date(input.ends_at),
          isActive: true,
        })
        .returning();

      return {
        data: { id: promo!.id },
        audit: {
          action: 'PROMOTION_CREATED',
          entityType: 'PROMOTION',
          entityId: promo!.id,
          after: { code: input.code.toUpperCase(), type: input.type, value: storedValue },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/admin/marketing');
    redirect('/admin/marketing');
  }
}

export async function togglePromotionAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'promotions:manage',
    schema: z.object({
      promotion_id: z.string().uuid(),
      is_active: z.boolean(),
    }),
    rawInput: {
      promotion_id: formData.get('promotion_id'),
      is_active: formData.get('is_active') === 'true',
    },
    handler: async ({ tx, input }) => {
      await tx
        .update(schema.promotions)
        .set({ isActive: input.is_active })
        .where(eq(schema.promotions.id, input.promotion_id));
      return {
        data: { id: input.promotion_id },
        audit: {
          action: 'PROMOTION_TOGGLED',
          entityType: 'PROMOTION',
          entityId: input.promotion_id,
          after: { is_active: input.is_active },
        },
      };
    },
  });

  if (result.ok) revalidatePath('/admin/marketing');
}

export async function moderateReviewAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'promotions:manage',
    schema: z.object({
      review_id: z.string().uuid(),
      status: z.enum(['PUBLISHED', 'HIDDEN', 'PENDING']),
    }),
    rawInput: {
      review_id: formData.get('review_id'),
      status: formData.get('status'),
    },
    handler: async ({ tx, input }) => {
      await tx
        .update(schema.productReviews)
        .set({ status: input.status })
        .where(eq(schema.productReviews.id, input.review_id));
      return {
        data: { id: input.review_id },
        audit: {
          action: 'REVIEW_MODERATED',
          entityType: 'REVIEW',
          entityId: input.review_id,
          after: { status: input.status },
        },
      };
    },
  });

  if (result.ok) revalidatePath('/admin/marketing');
}
