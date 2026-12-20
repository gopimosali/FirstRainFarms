import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { productBatches } from './catalog';
import { orders } from './orders';

export const inventoryReservations = pgTable(
  'inventory_reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references((): AnyPgColumn => orders.id),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => productBatches.id),
    quantity: integer('quantity').notNull(),
    status: text('status').notNull().default('HELD'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('chk_reservation_qty', sql`${t.quantity} > 0`),
    check(
      'chk_reservation_status',
      sql`${t.status} IN ('HELD', 'COMMITTED', 'RELEASED', 'EXPIRED')`,
    ),
    index('idx_reservations_held_expiry')
      .on(t.expiresAt)
      .where(sql`${t.status} = 'HELD'`),
  ],
);

export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => productBatches.id),
    deltaOnHand: integer('delta_on_hand').notNull().default(0),
    deltaReserved: integer('delta_reserved').notNull().default(0),
    reasonCode: text('reason_code').notNull(),
    referenceType: varchar('reference_type', { length: 40 }),
    referenceId: uuid('reference_id'),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    note: varchar('note', { length: 255 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_movement_reason',
      sql`${t.reasonCode} IN ('RESTOCK', 'RESERVE', 'RELEASE', 'SALE_COMMIT', 'RETURN_RESTOCK', 'DAMAGED_EXPIRED', 'MANUAL_ADJUST')`,
    ),
    index('idx_inventory_movements_batch').on(t.batchId, t.createdAt),
  ],
);
