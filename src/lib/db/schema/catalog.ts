import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  date,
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
import { shippingProfiles } from './shipping';
import { vendors } from './vendors';

const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  },
});

export const categories = pgTable('categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: varchar('slug', { length: 100 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  parentId: uuid('parent_id').references((): AnyPgColumn => categories.id),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id),
    slug: varchar('slug', { length: 150 }).notNull().unique(),
    title: varchar('title', { length: 200 }).notNull(),
    subtitle: varchar('subtitle', { length: 255 }),
    descriptionMd: text('description_md').notNull(),
    ingredients: text('ingredients').notNull(),
    shelfLifeDays: integer('shelf_life_days').notNull(),
    minShippableDays: integer('min_shippable_days').notNull().default(15),
    minShippableDaysIntl: integer('min_shippable_days_intl').notNull().default(75),
    isExportEligible: boolean('is_export_eligible').notNull().default(false),
    restrictedCountryCodes: jsonb('restricted_country_codes')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    exportHsCode: varchar('export_hs_code', { length: 20 }),
    storageInstructions: varchar('storage_instructions', { length: 255 }),
    villageOrigin: varchar('village_origin', { length: 150 }).notNull(),
    stateOrigin: varchar('state_origin', { length: 100 }).notNull(),
    fssaiLicenseNo: varchar('fssai_license_no', { length: 30 }),
    imageUrlsJson: jsonb('image_urls_json')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    journeyStepsJson: jsonb('journey_steps_json').$type<
      Array<{
        label?: string;
        title?: string;
        narrative?: string;
        whyItMatters?: string;
        imageUrl?: string;
        caption?: string;
      }> | null
    >(),
    approvalStatus: text('approval_status').notNull().default('DRAFT'),
    isSeasonal: boolean('is_seasonal').notNull().default(false),
    seasonLabel: varchar('season_label', { length: 80 }),
    seasonStartsOn: date('season_starts_on'),
    seasonEndsOn: date('season_ends_on'),
    preorderOpensAt: timestamp('preorder_opens_at', { withTimezone: true }),
    estimatedDispatchDate: date('estimated_dispatch_date'),
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`to_tsvector('english', coalesce(title, '') || ' ' || coalesce(subtitle, '') || ' ' || coalesce(ingredients, '') || ' ' || coalesce(village_origin, ''))`,
    ),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_product_approval_status',
      sql`${t.approvalStatus} IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED')`,
    ),
    check(
      'chk_product_seasonal_window',
      sql`(NOT ${t.isSeasonal} OR (${t.seasonStartsOn} IS NOT NULL AND ${t.seasonEndsOn} IS NOT NULL)) AND (${t.seasonStartsOn} IS NULL OR ${t.seasonEndsOn} IS NULL OR ${t.seasonEndsOn} >= ${t.seasonStartsOn})`,
    ),
    index('idx_products_search_vector').using('gin', t.searchVector),
    index('idx_products_vendor_active')
      .on(t.vendorId)
      .where(sql`${t.deletedAt} IS NULL`),
    index('idx_products_seasonal_active')
      .on(t.seasonStartsOn, t.seasonEndsOn)
      .where(sql`${t.isSeasonal} = TRUE AND ${t.deletedAt} IS NULL`),
  ],
);

export const productVariants = pgTable(
  'product_variants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    sku: varchar('sku', { length: 80 }).notNull().unique(),
    label: varchar('label', { length: 100 }).notNull(),
    packagingType: text('packaging_type').notNull().default('GLASS_JAR'),
    imageUrl: text('image_url'),
    isTrialSize: boolean('is_trial_size').notNull().default(false),
    mrpPaise: integer('mrp_paise').notNull(),
    salePricePaise: integer('sale_price_paise').notNull(),
    hsnCode: varchar('hsn_code', { length: 20 }).notNull(),
    gstRateBps: smallint('gst_rate_bps').notNull(),
    priceIncludesGst: boolean('price_includes_gst').notNull().default(true),
    netWeightGrams: integer('net_weight_grams').notNull(),
    grossWeightGrams: integer('gross_weight_grams').notNull(),
    lengthCm: smallint('length_cm').notNull(),
    widthCm: smallint('width_cm').notNull(),
    heightCm: smallint('height_cm').notNull(),
    shippingProfileId: uuid('shipping_profile_id')
      .notNull()
      .references((): AnyPgColumn => shippingProfiles.id),
    isMadeToOrder: boolean('is_made_to_order').notNull().default(false),
    madeToOrderDispatchDays: smallint('made_to_order_dispatch_days').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_variant_packaging_type',
      sql`${t.packagingType} IN ('GLASS_JAR', 'PET_EXPORT', 'TIN', 'POUCH', 'BOX')`,
    ),
    check('chk_variant_mrp_pos', sql`${t.mrpPaise} > 0`),
    check(
      'chk_variant_sale_price',
      sql`${t.salePricePaise} > 0 AND ${t.salePricePaise} <= ${t.mrpPaise}`,
    ),
    check('chk_variant_gst_bps', sql`${t.gstRateBps} IN (0, 500, 1200, 1800, 2800)`),
    check('chk_variant_mto_dispatch_days', sql`${t.madeToOrderDispatchDays} BETWEEN 1 AND 14`),
  ],
);

export const productBatches = pgTable(
  'product_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id),
    batchCode: varchar('batch_code', { length: 60 }).notNull().unique(),
    harvestDate: date('harvest_date').notNull(),
    packedDate: date('packed_date'),
    expiryDate: date('expiry_date').notNull(),
    labReportUrl: text('lab_report_url'),
    onHand: integer('on_hand').notNull().default(0),
    reserved: integer('reserved').notNull().default(0),
    available: integer('available').generatedAlwaysAs(sql`on_hand - reserved`),
    status: text('status').notNull().default('ACTIVE'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('chk_batch_on_hand', sql`${t.onHand} >= 0`),
    check('chk_batch_reserved', sql`${t.reserved} >= 0 AND ${t.reserved} <= ${t.onHand}`),
    check('chk_batch_status', sql`${t.status} IN ('ACTIVE', 'DEPLETED', 'EXPIRED', 'RECALLED')`),
    index('idx_batches_fefo')
      .on(t.variantId, t.expiryDate)
      .where(sql`${t.status} = 'ACTIVE'`),
  ],
);
