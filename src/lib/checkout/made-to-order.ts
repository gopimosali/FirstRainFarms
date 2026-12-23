import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';

type DbTransaction = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

export interface LateMtoCapacityPlan {
  variantId: string;
  windowId: string;
  quantity: number;
}

export async function commitHeldMtoReservations(tx: DbTransaction, orderId: string) {
  const holds = await tx
    .select()
    .from(schema.madeToOrderReservations)
    .where(
      and(
        eq(schema.madeToOrderReservations.orderId, orderId),
        eq(schema.madeToOrderReservations.status, 'HELD'),
      ),
    );

  for (const hold of holds.sort((a, b) => a.windowId.localeCompare(b.windowId))) {
    const updated = await tx
      .update(schema.madeToOrderWindows)
      .set({
        reserved: sql`${schema.madeToOrderWindows.reserved} - ${hold.quantity}`,
        committed: sql`${schema.madeToOrderWindows.committed} + ${hold.quantity}`,
        status: sql`CASE WHEN ${schema.madeToOrderWindows.committed} + ${hold.quantity} >= ${schema.madeToOrderWindows.capacity} THEN 'COMPLETED' ELSE ${schema.madeToOrderWindows.status} END`,
        closedAt: sql`CASE WHEN ${schema.madeToOrderWindows.committed} + ${hold.quantity} >= ${schema.madeToOrderWindows.capacity} THEN NOW() ELSE ${schema.madeToOrderWindows.closedAt} END`,
      })
      .where(
        and(
          eq(schema.madeToOrderWindows.id, hold.windowId),
          sql`${schema.madeToOrderWindows.reserved} >= ${hold.quantity}`,
        ),
      )
      .returning({ id: schema.madeToOrderWindows.id });
    if (updated.length === 0) throw new Error('MTO_RESERVATION_STATE_INVALID');
  }

  if (holds.length > 0) {
    await tx
      .update(schema.madeToOrderReservations)
      .set({ status: 'COMMITTED' })
      .where(
        and(
          eq(schema.madeToOrderReservations.orderId, orderId),
          eq(schema.madeToOrderReservations.status, 'HELD'),
        ),
      );
  }
}

export async function releaseHeldMtoReservations(
  tx: DbTransaction,
  orderId: string,
  status: 'EXPIRED' | 'RELEASED',
) {
  const holds = await tx
    .select()
    .from(schema.madeToOrderReservations)
    .where(
      and(
        eq(schema.madeToOrderReservations.orderId, orderId),
        eq(schema.madeToOrderReservations.status, 'HELD'),
      ),
    );

  for (const hold of holds.sort((a, b) => a.windowId.localeCompare(b.windowId))) {
    const updated = await tx
      .update(schema.madeToOrderWindows)
      .set({ reserved: sql`${schema.madeToOrderWindows.reserved} - ${hold.quantity}` })
      .where(
        and(
          eq(schema.madeToOrderWindows.id, hold.windowId),
          sql`${schema.madeToOrderWindows.reserved} >= ${hold.quantity}`,
        ),
      )
      .returning({ id: schema.madeToOrderWindows.id });
    if (updated.length === 0) throw new Error('MTO_RESERVATION_STATE_INVALID');
  }

  if (holds.length > 0) {
    await tx
      .update(schema.madeToOrderReservations)
      .set({ status })
      .where(
        and(
          eq(schema.madeToOrderReservations.orderId, orderId),
          eq(schema.madeToOrderReservations.status, 'HELD'),
        ),
      );
  }
}

export async function findLateMtoCapacityPlan(
  tx: DbTransaction,
  orderId: string,
): Promise<LateMtoCapacityPlan[] | null> {
  const expired = await tx
    .select()
    .from(schema.madeToOrderReservations)
    .where(
      and(
        eq(schema.madeToOrderReservations.orderId, orderId),
        inArray(schema.madeToOrderReservations.status, ['EXPIRED', 'RELEASED']),
      ),
    );
  if (expired.length === 0) return [];

  const quantityByVariant = new Map<string, number>();
  for (const reservation of expired) {
    quantityByVariant.set(
      reservation.variantId,
      (quantityByVariant.get(reservation.variantId) ?? 0) + reservation.quantity,
    );
  }

  const variantIds = [...quantityByVariant.keys()].sort();
  const windows = await tx
    .select()
    .from(schema.madeToOrderWindows)
    .where(
      and(
        inArray(schema.madeToOrderWindows.variantId, variantIds),
        eq(schema.madeToOrderWindows.status, 'OPEN'),
      ),
    )
    .orderBy(
      asc(schema.madeToOrderWindows.variantId),
      desc(schema.madeToOrderWindows.openedAt),
      asc(schema.madeToOrderWindows.id),
    )
    .for('update');

  const plans: LateMtoCapacityPlan[] = [];
  for (const variantId of variantIds) {
    const quantity = quantityByVariant.get(variantId)!;
    const window = windows.find(
      (candidate) =>
        candidate.variantId === variantId &&
        candidate.capacity - candidate.reserved - candidate.committed >= quantity,
    );
    if (!window) return null;
    plans.push({ variantId, windowId: window.id, quantity });
  }
  return plans;
}

export async function commitLateMtoCapacity(
  tx: DbTransaction,
  orderId: string,
  plans: LateMtoCapacityPlan[],
) {
  for (const plan of plans) {
    const updated = await tx
      .update(schema.madeToOrderWindows)
      .set({
        committed: sql`${schema.madeToOrderWindows.committed} + ${plan.quantity}`,
        status: sql`CASE WHEN ${schema.madeToOrderWindows.committed} + ${plan.quantity} >= ${schema.madeToOrderWindows.capacity} THEN 'COMPLETED' ELSE ${schema.madeToOrderWindows.status} END`,
        closedAt: sql`CASE WHEN ${schema.madeToOrderWindows.committed} + ${plan.quantity} >= ${schema.madeToOrderWindows.capacity} THEN NOW() ELSE ${schema.madeToOrderWindows.closedAt} END`,
      })
      .where(
        and(
          eq(schema.madeToOrderWindows.id, plan.windowId),
          eq(schema.madeToOrderWindows.status, 'OPEN'),
          sql`${schema.madeToOrderWindows.capacity} - ${schema.madeToOrderWindows.reserved} - ${schema.madeToOrderWindows.committed} >= ${plan.quantity}`,
        ),
      )
      .returning({ id: schema.madeToOrderWindows.id });
    if (updated.length === 0) throw new Error('MTO_CAPACITY_RECOVERY_RACE');

    await tx
      .update(schema.madeToOrderReservations)
      .set({ windowId: plan.windowId, status: 'COMMITTED' })
      .where(
        and(
          eq(schema.madeToOrderReservations.orderId, orderId),
          eq(schema.madeToOrderReservations.variantId, plan.variantId),
          inArray(schema.madeToOrderReservations.status, ['EXPIRED', 'RELEASED']),
        ),
      );
  }
}
