import { sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './auth';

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
