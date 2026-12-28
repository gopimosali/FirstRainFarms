import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { vendors } from './vendors';

export const uploads = pgTable(
  'uploads',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id),
    vendorId: uuid('vendor_id').references(() => vendors.id),
    purpose: text('purpose').notNull(),
    quarantineKey: text('quarantine_key').notNull().unique(),
    publicKey: text('public_key').unique(),
    mimeType: varchar('mime_type', { length: 80 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256Hex: varchar('sha256_hex', { length: 64 }),
    status: text('status').notNull().default('PENDING_UPLOAD'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    promotedAt: timestamp('promoted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check(
      'chk_upload_purpose',
      sql`${t.purpose} IN ('product_photo', 'claim_photo', 'review_photo', 'vendor_kyc', 'lab_report')`,
    ),
    check(
      'chk_upload_status',
      sql`${t.status} IN ('PENDING_UPLOAD', 'QUARANTINED', 'VERIFIED', 'PROMOTED', 'REJECTED')`,
    ),
    check('chk_upload_size_pos', sql`${t.sizeBytes} > 0`),
    index('idx_uploads_owner').on(t.ownerUserId, t.createdAt),
  ],
);

export const domainOutboxEvents = pgTable(
  'domain_outbox_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventName: varchar('event_name', { length: 100 }).notNull(),
    aggregateType: varchar('aggregate_type', { length: 50 }).notNull(),
    aggregateId: uuid('aggregate_id').notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
    status: text('status').notNull().default('PENDING'),
    attempts: smallint('attempts').notNull().default(0),
    lastError: text('last_error'),
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('chk_outbox_status', sql`${t.status} IN ('PENDING', 'DISPATCHED', 'FAILED')`),
    index('idx_outbox_pending')
      .on(t.availableAt)
      .where(sql`${t.status} = 'PENDING'`),
  ],
);

export const notificationLogs = pgTable(
  'notification_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    channel: text('channel').notNull(),
    templateKey: varchar('template_key', { length: 80 }).notNull(),
    recipient: varchar('recipient', { length: 255 }).notNull(),
    referenceType: varchar('reference_type', { length: 40 }),
    referenceId: uuid('reference_id'),
    providerMsgId: varchar('provider_msg_id', { length: 150 }),
    status: text('status').notNull().default('QUEUED'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('chk_notification_channel', sql`${t.channel} IN ('EMAIL', 'WHATSAPP', 'SMS')`),
    check(
      'chk_notification_status',
      sql`${t.status} IN ('QUEUED', 'SENT', 'DELIVERED', 'FAILED')`,
    ),
    index('idx_notification_logs_ref').on(t.referenceType, t.referenceId),
  ],
);

export const storefrontSettings = pgTable('storefront_settings', {
  key: varchar('key', { length: 80 }).primaryKey(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().notNull(),
  updatedBy: uuid('updated_by').references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    provider: varchar('provider', { length: 30 }).notNull(),
    eventId: varchar('event_id', { length: 150 }).notNull(),
    eventType: varchar('event_type', { length: 80 }).notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>(),
    processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('uq_webhook_provider_event').on(t.provider, t.eventId)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    action: varchar('action', { length: 80 }).notNull(),
    entityType: varchar('entity_type', { length: 50 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    beforeJson: jsonb('before_json').$type<Record<string, unknown>>(),
    afterJson: jsonb('after_json').$type<Record<string, unknown>>(),
    ipAddress: varchar('ip_address', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_audit_logs_entity').on(t.entityType, t.entityId, t.createdAt),
    index('idx_audit_logs_actor').on(t.actorUserId, t.createdAt),
  ],
);
