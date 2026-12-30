import { and, eq, inArray, sql } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFreshSessionWithPermissions } from '@/lib/auth/guards';
import { remainingMadeToOrderCapacity } from '@/lib/checkout/made-to-order-rules';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

const mtoWindowActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('pause'),
  }),
  z.object({
    action: z.literal('reopen'),
    capacity: z.number().int().min(1, 'Enter at least 1 pack').max(100000),
  }),
]);

/**
 * 1-click Pause / Reopen Made-to-Order harvest windows for a product.
 * - Platform staff with `products:write` can pause/reopen any MTO product.
 * - Vendors with `products:write` are strictly scoped to their own `vendor_id`.
 * - Closing a window NEVER affects already-placed or paid orders; it only stops new orders.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getFreshSessionWithPermissions().catch(() => null);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });
  }
  if (!session.permissions.has('products:write')) {
    return NextResponse.json(
      { ok: false, error: 'You do not have permission to update harvest windows.' },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ ok: false, error: 'Invalid product ID.' }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = mtoWindowActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid harvest window request.' },
      { status: 400 },
    );
  }

  const isVendor = Boolean(session.user.vendorId);
  const reqHeaders = await headers();
  const ipAddress =
    reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    reqHeaders.get('x-real-ip') ??
    null;

  const db = getDb();

  try {
    const result = await db.transaction(async (tx) => {
      const [product] = await tx
        .select({
          id: schema.products.id,
          slug: schema.products.slug,
          title: schema.products.title,
        })
        .from(schema.products)
        .where(
          isVendor
            ? and(eq(schema.products.id, id), eq(schema.products.vendorId, session.user.vendorId!))
            : eq(schema.products.id, id),
        )
        .limit(1);

      if (!product) {
        throw new Error('PRODUCT_NOT_FOUND: Product not found or access denied.');
      }

      const mtoVariants = await tx
        .select({
          id: schema.productVariants.id,
          isActive: schema.productVariants.isActive,
        })
        .from(schema.productVariants)
        .where(
          and(
            eq(schema.productVariants.productId, product.id),
            eq(schema.productVariants.isMadeToOrder, true),
          ),
        );

      if (mtoVariants.length === 0) {
        throw new Error(
          'NOT_MADE_TO_ORDER: This product does not have made-to-order enabled on any variant.',
        );
      }

      const allMtoVariantIds = mtoVariants.map((v) => v.id);

      if (parsed.data.action === 'pause') {
        const closedRows = await tx
          .update(schema.madeToOrderWindows)
          .set({ status: 'CLOSED', closedAt: new Date() })
          .where(
            and(
              inArray(schema.madeToOrderWindows.variantId, allMtoVariantIds),
              eq(schema.madeToOrderWindows.status, 'OPEN'),
            ),
          )
          .returning({ id: schema.madeToOrderWindows.id });

        await tx.insert(schema.auditLogs).values({
          actorUserId: session.user.id,
          action: 'MTO_WINDOW_PAUSED',
          entityType: 'PRODUCT',
          entityId: product.id,
          beforeJson: { open_windows_closed: closedRows.length },
          afterJson: { status: 'PAUSED', total_available: 0 },
          ipAddress,
        });

        return {
          productId: product.id,
          slug: product.slug,
          action: 'pause' as const,
          affectedCount: closedRows.length,
          totalAvailable: 0,
        };
      }

      // action === 'reopen'
      const activeMtoVariantIds = mtoVariants.filter((v) => v.isActive).map((v) => v.id);
      if (activeMtoVariantIds.length === 0) {
        throw new Error('NO_ACTIVE_MTO_VARIANTS: Activate at least one variant before reopening.');
      }

      const addCap = parsed.data.capacity;
      for (const variantId of activeMtoVariantIds) {
        const [openWindow] = await tx
          .select({ id: schema.madeToOrderWindows.id })
          .from(schema.madeToOrderWindows)
          .where(
            and(
              eq(schema.madeToOrderWindows.variantId, variantId),
              eq(schema.madeToOrderWindows.status, 'OPEN'),
            ),
          )
          .limit(1);

        if (openWindow) {
          await tx
            .update(schema.madeToOrderWindows)
            .set({ capacity: sql`${schema.madeToOrderWindows.capacity} + ${addCap}` })
            .where(eq(schema.madeToOrderWindows.id, openWindow.id));
        } else {
          await tx.insert(schema.madeToOrderWindows).values({
            variantId,
            capacity: addCap,
            status: 'OPEN',
            createdBy: session.user.id,
          });
        }
      }

      const openWindows = await tx
        .select({
          capacity: schema.madeToOrderWindows.capacity,
          reserved: schema.madeToOrderWindows.reserved,
          committed: schema.madeToOrderWindows.committed,
        })
        .from(schema.madeToOrderWindows)
        .where(
          and(
            inArray(schema.madeToOrderWindows.variantId, activeMtoVariantIds),
            eq(schema.madeToOrderWindows.status, 'OPEN'),
          ),
        );

      const totalAvailable = openWindows.reduce(
        (sum, w) => sum + remainingMadeToOrderCapacity(w),
        0,
      );

      await tx.insert(schema.auditLogs).values({
        actorUserId: session.user.id,
        action: 'MTO_WINDOW_REOPENED',
        entityType: 'PRODUCT',
        entityId: product.id,
        beforeJson: { variant_count: activeMtoVariantIds.length },
        afterJson: { status: 'OPEN', added_capacity_per_variant: addCap, total_available: totalAvailable },
        ipAddress,
      });

      return {
        productId: product.id,
        slug: product.slug,
        action: 'reopen' as const,
        affectedCount: activeMtoVariantIds.length,
        totalAvailable,
      };
    });

    revalidateTag('catalog', 'max');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath(`/products/${result.slug}`);
    revalidatePath(`/admin/products/${result.productId}`);
    revalidatePath(`/admin/products/${result.productId}/edit`);
    revalidatePath(`/vendor/products/${result.productId}/edit`);

    return NextResponse.json({
      ok: true,
      action: result.action,
      affected_count: result.affectedCount,
      total_available: result.totalAvailable,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update harvest window.';
    const status = message.startsWith('PRODUCT_NOT_FOUND')
      ? 404
      : message.startsWith('NOT_MADE_TO_ORDER') || message.startsWith('NO_ACTIVE_MTO_VARIANTS')
        ? 422
        : 500;
    return NextResponse.json(
      { ok: false, error: message.replace(/^[A-Z0-9_]+:\s*/, '') },
      { status },
    );
  }
}
