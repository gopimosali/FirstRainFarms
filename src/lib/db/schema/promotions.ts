import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { productVariants } from './catalog';
import { orders } from './orders';

export const campaigns = pgTable('campaigns', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: varchar('slug', { length: 120 }).notNull().unique(),
  name: varchar('name', { length: 150 }).notNull(),
  heroHeadline: varchar('hero_headline', { length: 200 }).notNull(),
  heroSubcopy: varchar('hero_subcopy', { length: 300 }),
  themeBannerUrl: text('theme_banner_url'),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const promotions = pgTable(
  'promotions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    campaignId: uuid('campaign_id').references(() => campaigns.id),
    code: varchar('code', { length: 50 }).unique(),
    type: text('type').notNull(),
    value: integer('value').notNull(),
    minCartPaise: integer('min_cart_paise').notNull().default(0),
    maxDiscountPaise: integer('max_discount_paise'),
    scope: text('scope').notNull().default('ALL'),
    scopeIdsJson: jsonb('scope_ids_json').$type<string[]>(),
    fundedBy: text('funded_by').notNull().default('PLATFORM'),
    stackable: boolean('stackable').notNull().default(false),
    usageLimitTotal: integer('usage_limit_total'),
    currentUses: integer('current_uses').notNull().default(0),
    usageLimitPerUser: integer('usage_limit_per_user'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_promo_type',
      sql`${t.type} IN ('PERCENT_OFF', 'FLAT_OFF', 'FREE_SHIPPING', 'BXGY', 'TIERED_GIFT')`,
    ),
    check('chk_promo_scope', sql`${t.scope} IN ('ALL', 'CATEGORY', 'PRODUCT', 'VENDOR')`),
    check('chk_promo_funded_by', sql`${t.fundedBy} IN ('PLATFORM', 'VENDOR')`),
  ],
);

export const promotionRedemptions = pgTable(
  'promotion_redemptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    promotionId: uuid('promotion_id')
      .notNull()
      .references(() => promotions.id),
    orderId: uuid('order_id')
      .notNull()
      .references((): AnyPgColumn => orders.id),
    userId: uuid('user_id').references(() => users.id),
    customerPhoneE164: varchar('customer_phone_e164', { length: 20 }).notNull(),
    discountPaise: integer('discount_paise').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('uq_promo_redemptions_order_promo').on(t.orderId, t.promotionId),
    index('idx_promo_redemptions_lookup').on(t.promotionId, t.customerPhoneE164),
  ],
);

export const bundles = pgTable('bundles', {
  id: uuid('id').defaultRandom().primaryKey(),
  productVariantId: uuid('product_variant_id')
    .notNull()
    .unique()
    .references(() => productVariants.id),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const bundleItems = pgTable(
  'bundle_items',
  {
    bundleId: uuid('bundle_id')
      .notNull()
      .references(() => bundles.id, { onDelete: 'cascade' }),
    componentVariantId: uuid('component_variant_id')
      .notNull()
      .references(() => productVariants.id),
    quantity: integer('quantity').notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.bundleId, t.componentVariantId] }),
    check('chk_bundle_item_qty', sql`${t.quantity} > 0`),
  ],
);
