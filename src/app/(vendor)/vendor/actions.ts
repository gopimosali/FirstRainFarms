'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { schema } from '@/lib/db';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';

const advanceVendorOrderSchema = z.object({
  vendor_order_id: z.string().uuid(),
  next_status: z.enum(['PACKING', 'READY_TO_SHIP']),
});

/**
 * Strictly vendor_id-scoped fulfillment update: a producer can NEVER mutate another producer's order.
 */
export async function advanceVendorOrderStatusAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'orders:fulfill',
    requireVendor: true,
    schema: advanceVendorOrderSchema,
    rawInput: {
      vendor_order_id: formData.get('vendor_order_id'),
      next_status: formData.get('next_status'),
    },
    handler: async ({ tx, input, vendorId }) => {
      const updated = await tx
        .update(schema.vendorOrders)
        .set({ fulfillmentStatus: input.next_status })
        .where(
          and(
            eq(schema.vendorOrders.id, input.vendor_order_id),
            eq(schema.vendorOrders.vendorId, vendorId!),
          ),
        )
        .returning({ id: schema.vendorOrders.id });

      if (updated.length === 0) throw new Error('VENDOR_ORDER_NOT_FOUND');

      return {
        data: { id: input.vendor_order_id, status: input.next_status },
        audit: {
          action: 'VENDOR_ORDER_STATUS_UPDATED',
          entityType: 'VENDOR_ORDER',
          entityId: input.vendor_order_id,
          after: { fulfillment_status: input.next_status, vendor_id: vendorId },
        },
      };
    },
  });

  if (result.ok) {
    revalidatePath('/vendor');
  }
}
