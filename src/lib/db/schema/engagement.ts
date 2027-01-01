import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { products, productVariants } from './catalog';
import { orderItems } from './orders';

export const customerWalletEntries = pgTable(
  'customer_wallet_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    entryType: text('entry_type').notNull(),
    amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
    referenceType: varchar('reference_type', { length: 40 }),
    referenceId: uuid('reference_id'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    expiryProcessedAt: timestamp('expiry_processed_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_wallet_entry_type',
      sql`${t.entryType} IN ('CLAIM_CREDIT', 'GOODWILL_BONUS', 'REFERRAL_REWARD', 'ORDER_REDEMPTION', 'ORDER_REVERSAL', 'EXPIRY')`,
    ),
    index('idx_wallet_entries_user').on(t.userId, t.createdAt),
  ],
);

export const customerAddresses = pgTable(
  'customer_addresses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 40 }).notNull().default('Home'),
    recipientName: varchar('recipient_name', { length: 150 }).notNull(),
    phoneE164: varchar('phone_e164', { length: 20 }).notNull(),
    line1: varchar('line1', { length: 200 }).notNull(),
    line2: varchar('line2', { length: 200 }),
    landmark: varchar('landmark', { length: 150 }),
    city: varchar('city', { length: 100 }).notNull(),
    state: varchar('state', { length: 100 }).notNull(),
    pincode: varchar('pincode', { length: 10 }).notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_customer_addresses_user').on(t.userId)],
);

export const productReviews = pgTable(
  'product_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    orderItemId: uuid('order_item_id')
      .notNull()
      .unique()
      .references(() => orderItems.id),
    rating: smallint('rating').notNull(),
    title: varchar('title', { length: 150 }),
    body: text('body'),
    photoUrlsJson: jsonb('photo_urls_json').$type<string[]>(),
    photoUploadIdsJson: jsonb('photo_upload_ids_json').$type<string[]>(),
    reviewerCity: varchar('reviewer_city', { length: 100 }),
    helpfulCount: integer('helpful_count').notNull().default(0),
    status: text('status').notNull().default('PENDING'),
    vendorReply: text('vendor_reply'),
    vendorRepliedAt: timestamp('vendor_replied_at', { withTimezone: true }),
    vendorRepliedBy: uuid('vendor_replied_by').references(() => users.id),
    moderatedBy: uuid('moderated_by').references(() => users.id),
    moderatedAt: timestamp('moderated_at', { withTimezone: true }),
    moderationNote: varchar('moderation_note', { length: 300 }),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check('chk_review_rating', sql`${t.rating} BETWEEN 1 AND 5`),
    check('chk_review_status', sql`${t.status} IN ('PENDING', 'PUBLISHED', 'HIDDEN')`),
    check('chk_review_helpful_nonneg', sql`${t.helpfulCount} >= 0`),
    index('idx_reviews_product_published')
      .on(t.productId, t.createdAt)
      .where(sql`${t.status} = 'PUBLISHED'`),
    index('idx_reviews_user_product').on(t.userId, t.productId),
    index('idx_reviews_status_created').on(t.status, t.createdAt),
  ],
);

export const productReviewVotes = pgTable(
  'product_review_votes',
  {
    reviewId: uuid('review_id')
      .notNull()
      .references(() => productReviews.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.reviewId, t.userId] }),
    index('idx_review_votes_user').on(t.userId),
  ],
);

export const productWaitlists = pgTable(
  'product_waitlists',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id),
    email: text('email'),
    phoneE164: varchar('phone_e164', { length: 20 }),
    notifiedAt: timestamp('notified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('chk_waitlist_contact', sql`${t.email} IS NOT NULL OR ${t.phoneE164} IS NOT NULL`),
    index('idx_waitlists_pending')
      .on(t.variantId)
      .where(sql`${t.notifiedAt} IS NULL`),
  ],
);

export const seasonalProductInterests = pgTable(
  'seasonal_product_interests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    fullName: varchar('full_name', { length: 120 }).notNull(),
    email: varchar('email', { length: 160 }).notNull(),
    seasonLabel: varchar('season_label', { length: 80 }),
    seasonStartsOn: date('season_starts_on'),
    source: varchar('source', { length: 40 }).notNull().default('pdp'),
    notifiedAt: timestamp('notified_at', { withTimezone: true }),
    notifiedBy: uuid('notified_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check(
      'chk_seasonal_interest_source',
      sql`${t.source} IN ('pdp', 'product_card', 'seasonal_page')`,
    ),
    uniqueIndex('uq_seasonal_interest_pending_email')
      .on(t.productId, t.email)
      .where(sql`${t.notifiedAt} IS NULL`),
    index('idx_seasonal_interest_product_created').on(t.productId, t.createdAt),
    index('idx_seasonal_interest_pending')
      .on(t.productId)
      .where(sql`${t.notifiedAt} IS NULL`),
  ],
);
