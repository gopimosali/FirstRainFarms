import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { orders, vendorOrders } from './orders';

export const shippingProfiles = pgTable('shipping_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 40 }).notNull().unique(),
  name: varchar('name', { length: 100 }).notNull(),
  requiresLocal: boolean('requires_local').notNull().default(false),
  baseFeePaise: integer('base_fee_paise').notNull().default(0),
  freeAbovePaise: integer('free_above_paise'),
  dispatchCutoffIst: smallint('dispatch_cutoff_ist'),
  noDispatchWeekdays: jsonb('no_dispatch_weekdays')
    .$type<number[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
});

export const serviceablePincodes = pgTable(
  'serviceable_pincodes',
  {
    pincode: varchar('pincode', { length: 10 }).primaryKey(),
    city: varchar('city', { length: 100 }).notNull(),
    state: varchar('state', { length: 100 }).notNull(),
    localFreshOk: boolean('local_fresh_ok').notNull().default(false),
    deliverySlots: jsonb('delivery_slots').$type<string[]>(),
    dispatchMode: text('dispatch_mode').notNull().default('MANUAL'),
    originPincode: varchar('origin_pincode', { length: 10 }),
    originLat: doublePrecision('origin_lat'),
    originLng: doublePrecision('origin_lng'),
  },
  (t) => [
    check(
      'chk_serviceable_pincode_dispatch_mode',
      sql`${t.dispatchMode} IN ('MANUAL', 'SHIPROCKET')`,
    ),
  ],
);

export const exportDispatchBatches = pgTable(
  'export_dispatch_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    batchCode: varchar('batch_code', { length: 40 }).notNull().unique(),
    corridor: text('corridor').notNull(),
    cutoffAt: timestamp('cutoff_at', { withTimezone: true }).notNull(),
    scheduledDispatchDate: date('scheduled_dispatch_date').notNull(),
    courierProvider: text('courier_provider').notNull().default('SHIPROCKETX'),
    masterAwb: varchar('master_awb', { length: 100 }),
    status: text('status').notNull().default('OPEN'),
    totalOrders: integer('total_orders').notNull().default(0),
    totalBillableGrams: integer('total_billable_grams').notNull().default(0),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_export_batch_corridor',
      sql`${t.corridor} IN ('US_CA', 'UK_EU', 'UAE_SG', 'AU_NZ', 'ROW')`,
    ),
    check(
      'chk_export_batch_provider',
      sql`${t.courierProvider} IN ('SHIPROCKETX', 'DHL', 'FEDEX', 'ARAMEX', 'INDIA_POST_EMS', 'MANUAL')`,
    ),
    check(
      'chk_export_batch_status',
      sql`${t.status} IN ('OPEN', 'LOCKED', 'PACKING', 'CUSTOMS_CLEARED', 'IN_TRANSIT', 'COMPLETED')`,
    ),
    index('idx_export_batches_open')
      .on(t.corridor, t.cutoffAt)
      .where(sql`${t.status} = 'OPEN'`),
  ],
);

export const shippingZoneRates = pgTable(
  'shipping_zone_rates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    corridor: text('corridor').notNull(),
    countryCodesJson: jsonb('country_codes_json').$type<string[]>().notNull(),
    minWeightGrams: integer('min_weight_grams').notNull(),
    maxWeightGrams: integer('max_weight_grams').notNull(),
    baseRatePaise: integer('base_rate_paise').notNull(),
    minOrderPaise: integer('min_order_paise').notNull().default(400000),
    freeAbovePaise: integer('free_above_paise'),
    estimatedTransitDays: varchar('estimated_transit_days', { length: 20 })
      .notNull()
      .default('7-12 days'),
    isActive: boolean('is_active').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_zone_corridor',
      sql`${t.corridor} IN ('US_CA', 'UK_EU', 'UAE_SG', 'AU_NZ', 'ROW')`,
    ),
    check(
      'chk_zone_weight_range',
      sql`${t.minWeightGrams} >= 0 AND ${t.maxWeightGrams} > ${t.minWeightGrams}`,
    ),
    check('chk_zone_rate_non_neg', sql`${t.baseRatePaise} >= 0`),
  ],
);

export const shipments = pgTable(
  'shipments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references((): AnyPgColumn => orders.id),
    vendorOrderId: uuid('vendor_order_id').references((): AnyPgColumn => vendorOrders.id),
    exportBatchId: uuid('export_batch_id').references(() => exportDispatchBatches.id),
    isInternational: boolean('is_international').notNull().default(false),
    originType: text('origin_type').notNull(),
    provider: text('provider').notNull(),
    providerShipmentId: varchar('provider_shipment_id', { length: 100 }),
    awbCode: varchar('awb_code', { length: 100 }),
    courierName: varchar('courier_name', { length: 100 }),
    status: text('status').notNull().default('PENDING'),
    deadWeightGrams: integer('dead_weight_grams').notNull(),
    lengthCm: smallint('length_cm').notNull(),
    widthCm: smallint('width_cm').notNull(),
    heightCm: smallint('height_cm').notNull(),
    billedWeightGrams: integer('billed_weight_grams'),
    shippingCostPaise: integer('shipping_cost_paise').notNull().default(0),
    weightDiscrepancyPaise: integer('weight_discrepancy_paise').notNull().default(0),
    labelUrl: text('label_url'),
    trackingUrl: text('tracking_url'),
    isReplacement: boolean('is_replacement').notNull().default(false),
    manifestedAt: timestamp('manifested_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('chk_shipment_origin', sql`${t.originType} IN ('VENDOR', 'HUB')`),
    check(
      'chk_shipment_provider',
      sql`${t.provider} IN ('SHIPROCKET', 'SHIPROCKETX', 'DELHIVERY', 'DHL', 'FEDEX', 'ARAMEX', 'INDIA_POST_EMS', 'LOCAL_RIDER', 'MANUAL')`,
    ),
    check(
      'chk_shipment_status',
      sql`${t.status} IN ('PENDING', 'MANIFESTED', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'NDR', 'RTO_IN_TRANSIT', 'RTO_DELIVERED', 'CANCELLED')`,
    ),
    index('idx_shipments_order').on(t.orderId),
    index('idx_shipments_awb')
      .on(t.awbCode)
      .where(sql`${t.awbCode} IS NOT NULL`),
  ],
);

export const shipmentEvents = pgTable(
  'shipment_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    shipmentId: uuid('shipment_id')
      .notNull()
      .references(() => shipments.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 50 }).notNull(),
    location: varchar('location', { length: 150 }),
    rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_shipment_events_shipment').on(t.shipmentId, t.occurredAt)],
);
