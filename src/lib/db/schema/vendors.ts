import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  date,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { vendorOrders } from './orders';

export const vendors = pgTable(
  'vendors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: varchar('slug', { length: 120 }).notNull().unique(),
    businessName: varchar('business_name', { length: 180 }).notNull(),
    contactName: varchar('contact_name', { length: 150 }).notNull(),
    contactEmail: text('contact_email').notNull(),
    contactPhone: varchar('contact_phone', { length: 20 }).notNull(),
    village: varchar('village', { length: 120 }).notNull(),
    district: varchar('district', { length: 120 }).notNull(),
    state: varchar('state', { length: 100 }).notNull(),
    stateCode: char('state_code', { length: 2 }).notNull(),
    pickupPincode: varchar('pickup_pincode', { length: 10 }).notNull(),
    pickupAddress: jsonb('pickup_address').$type<Record<string, unknown>>().notNull(),
    originStoryMd: text('origin_story_md'),
    heroImageUrl: text('hero_image_url'),
    fulfillmentMode: text('fulfillment_mode').notNull().default('HUB_CONSOLIDATED'),
    // First Rain Farms is sole Seller of Record (PRINCIPAL_INVENTORY) by default
    taxModel: text('tax_model').notNull().default('PRINCIPAL_INVENTORY'),
    gstin: varchar('gstin', { length: 20 }),
    // Primary producers selling their own fresh farm produce may be FSSAI-exempt;
    // non-exempt vendors must carry license + expiry (chk_vendor_fssai_required).
    fssaiExempt: boolean('fssai_exempt').notNull().default(false),
    fssaiLicenseNo: varchar('fssai_license_no', { length: 30 }),
    fssaiExpiresAt: date('fssai_expires_at'),
    fssaiDocR2Key: text('fssai_doc_r2_key'),
    commissionBps: smallint('commission_bps').notNull().default(1500),
    status: text('status').notNull().default('PENDING_APPROVAL'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_vendor_fulfillment_mode',
      sql`${t.fulfillmentMode} IN ('VENDOR_DIRECT', 'HUB_CONSOLIDATED', 'LOCAL_DELIVERY')`,
    ),
    check(
      'chk_vendor_tax_model',
      sql`${t.taxModel} IN ('PRINCIPAL_INVENTORY', 'MARKETPLACE_ECO')`,
    ),
    check('chk_vendor_commission_bps', sql`${t.commissionBps} >= 0 AND ${t.commissionBps} <= 5000`),
    check(
      'chk_vendor_status',
      sql`${t.status} IN ('PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'ARCHIVED')`,
    ),
    check(
      'chk_vendor_fssai_required',
      sql`${t.fssaiExempt} OR (${t.fssaiLicenseNo} IS NOT NULL AND ${t.fssaiExpiresAt} IS NOT NULL)`,
    ),
    check(
      'chk_eco_requires_gstin',
      sql`${t.taxModel} != 'MARKETPLACE_ECO' OR ${t.gstin} IS NOT NULL`,
    ),
  ],
);

export const vendorPayoutAccounts = pgTable('vendor_payout_accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  vendorId: uuid('vendor_id')
    .notNull()
    .unique()
    .references(() => vendors.id),
  accountHolderName: varchar('account_holder_name', { length: 150 }).notNull(),
  bankName: varchar('bank_name', { length: 120 }),
  accountNumberLast4: varchar('account_number_last4', { length: 4 }),
  accountNumberEnc: text('account_number_enc'),
  ifscCode: varchar('ifsc_code', { length: 20 }),
  upiId: varchar('upi_id', { length: 100 }),
  cancelledChequeR2Key: text('cancelled_cheque_r2_key'),
  razorpayAccountId: varchar('razorpay_account_id', { length: 100 }),
  bankVerified: boolean('bank_verified').notNull().default(false),
  verifiedBy: uuid('verified_by').references((): AnyPgColumn => users.id),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const vendorPayoutBatches = pgTable(
  'vendor_payout_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    idempotencyKey: varchar('idempotency_key', { length: 80 }).notNull().unique(),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id),
    totalAmountPaise: bigint('total_amount_paise', { mode: 'number' }).notNull(),
    status: text('status').notNull().default('DRAFT'),
    utrReference: varchar('utr_reference', { length: 100 }).unique(),
    statementR2Key: text('statement_r2_key'),
    executedBy: uuid('executed_by')
      .notNull()
      .references((): AnyPgColumn => users.id),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('chk_payout_amount_pos', sql`${t.totalAmountPaise} > 0`),
    check('chk_payout_status', sql`${t.status} IN ('DRAFT', 'PROCESSING', 'PAID', 'FAILED')`),
  ],
);

export const vendorLedgerEntries = pgTable(
  'vendor_ledger_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id),
    vendorOrderId: uuid('vendor_order_id').references((): AnyPgColumn => vendorOrders.id),
    payoutBatchId: uuid('payout_batch_id').references(() => vendorPayoutBatches.id),
    entryType: text('entry_type').notNull(),
    amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
    note: varchar('note', { length: 255 }),
    createdBy: uuid('created_by').references((): AnyPgColumn => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_vendor_ledger_entry_type',
      sql`${t.entryType} IN ('ORDER_CREDIT', 'PLATFORM_COMMISSION', 'SHIPPING_DEDUCTION', 'TCS_DEDUCTION', 'TDS_DEDUCTION', 'REFUND_CLAWBACK', 'DISPUTE_HOLD', 'ADJUSTMENT', 'PAYOUT_SETTLEMENT')`,
    ),
    index('idx_vendor_ledger_vendor').on(t.vendorId, t.createdAt),
    uniqueIndex('uq_vendor_ledger_settlement')
      .on(t.vendorOrderId, t.entryType)
      .where(
        sql`${t.vendorOrderId} IS NOT NULL AND ${t.entryType} IN ('ORDER_CREDIT', 'PLATFORM_COMMISSION', 'TCS_DEDUCTION', 'TDS_DEDUCTION')`,
      ),
  ],
);
