import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { productBatches, products, productVariants } from './catalog';
import { bundles } from './promotions';
import { exportDispatchBatches } from './shipping';
import { vendors } from './vendors';

export interface CartItemJson {
  variant_id: string;
  quantity: number;
}

export interface AttributionJson {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  creator_code?: string;
  guest_account_requested?: boolean;
  guest_address_label?: string;
  manual_payment_marked_paid?: boolean;
  manual_payment_marked_paid_at?: string;
  manual_payment_notified_at?: string;
  manual_payment_alert_count?: number;
  manual_payment_channel?: string;
  manual_utr_submitted?: string;
  manual_utr_submitted_at?: string;
  cancelled_by_admin_at?: string;
}

export const carts = pgTable(
  'carts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    guestToken: varchar('guest_token', { length: 80 }).unique(),
    destinationCountryCode: varchar('destination_country_code', { length: 2 })
      .notNull()
      .default('IN'),
    pincode: varchar('pincode', { length: 10 }),
    couponCode: varchar('coupon_code', { length: 50 }),
    itemsJson: jsonb('items_json')
      .$type<CartItemJson[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    abandonedNotifiedAt: timestamp('abandoned_notified_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('chk_cart_owner', sql`${t.userId} IS NOT NULL OR ${t.guestToken} IS NOT NULL`),
  ],
);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderNumber: varchar('order_number', { length: 30 }).notNull().unique(),
    idempotencyKey: varchar('idempotency_key', { length: 80 }).notNull().unique(),
    source: text('source').notNull().default('WEB'),
    attributionJson: jsonb('attribution_json').$type<AttributionJson>(),
    userId: uuid('user_id').references(() => users.id),
    customerName: varchar('customer_name', { length: 150 }).notNull(),
    customerEmail: text('customer_email'),
    customerPhoneE164: varchar('customer_phone_e164', { length: 20 }).notNull(),
    shippingAddressJson: jsonb('shipping_address_json')
      .$type<Record<string, unknown>>()
      .notNull(),
    billingAddressJson: jsonb('billing_address_json').$type<Record<string, unknown>>(),
    isExport: boolean('is_export').notNull().default(false),
    destinationCountryCode: varchar('destination_country_code', { length: 2 })
      .notNull()
      .default('IN'),
    exportBatchId: uuid('export_batch_id').references(() => exportDispatchBatches.id),
    incoterm: text('incoterm'),
    presentmentCurrency: varchar('presentment_currency', { length: 3 })
      .notNull()
      .default('INR'),
    presentmentTotalMinor: integer('presentment_total_minor'),
    fxRateSnapshot: numeric('fx_rate_snapshot', { precision: 12, scale: 6 }),
    isGift: boolean('is_gift').notNull().default(false),
    giftMessage: varchar('gift_message', { length: 300 }),
    subtotalPaise: integer('subtotal_paise').notNull(),
    discountPaise: integer('discount_paise').notNull().default(0),
    shippingFeePaise: integer('shipping_fee_paise').notNull().default(0),
    shippingGstRateBps: smallint('shipping_gst_rate_bps').notNull().default(0),
    shippingTaxPaise: integer('shipping_tax_paise').notNull().default(0),
    walletUsedPaise: integer('wallet_used_paise').notNull().default(0),
    taxTotalPaise: integer('tax_total_paise').notNull(),
    grandTotalPaise: integer('grand_total_paise').notNull(),
    amountDuePaise: integer('amount_due_paise').notNull(),
    refundedTotalPaise: integer('refunded_total_paise').notNull().default(0),
    hasActiveDispute: boolean('has_active_dispute').notNull().default(false),
    couponCodeSnapshot: varchar('coupon_code_snapshot', { length: 50 }),
    razorpayOrderId: varchar('razorpay_order_id', { length: 100 }).unique(),
    razorpayPaymentId: varchar('razorpay_payment_id', { length: 100 }).unique(),
    paymentMethod: varchar('payment_method', { length: 40 }),
    paymentStatus: text('payment_status').notNull().default('PENDING'),
    fulfillmentStatus: text('fulfillment_status').notNull().default('UNFULFILLED'),
    returnClaimStatus: text('return_claim_status').notNull().default('NONE'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_order_source',
      sql`${t.source} IN ('WEB', 'WHATSAPP_ASSISTED', 'CORPORATE_GIFTING')`,
    ),
    check('chk_order_incoterm', sql`${t.incoterm} IS NULL OR ${t.incoterm} IN ('DDU', 'DDP')`),
    check(
      'chk_order_payment_status',
      sql`${t.paymentStatus} IN ('PENDING','PAID','PARTIALLY_REFUNDED','REFUNDED','FAILED','EXPIRED','PAID_REFUND_REQUIRED')`,
    ),
    check(
      'chk_order_fulfillment_status',
      sql`${t.fulfillmentStatus} IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP','PARTIALLY_SHIPPED','SHIPPED','DELIVERED','RTO','CANCELLED')`,
    ),
    check(
      'chk_order_return_claim_status',
      sql`${t.returnClaimStatus} IN ('NONE','REQUESTED','UNDER_REVIEW','APPROVED_REFUND','APPROVED_REPLACEMENT','REJECTED','CLOSED')`,
    ),
    index('idx_orders_user_id').on(t.userId),
    index('idx_orders_phone').on(t.customerPhoneE164),
  ],
);

export const madeToOrderWindows = pgTable(
  'made_to_order_windows',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id),
    capacity: integer('capacity').notNull(),
    reserved: integer('reserved').notNull().default(0),
    committed: integer('committed').notNull().default(0),
    status: text('status').notNull().default('OPEN'),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id),
  },
  (t) => [
    check('chk_mto_window_capacity', sql`${t.capacity} > 0`),
    check(
      'chk_mto_window_counts',
      sql`${t.reserved} >= 0 AND ${t.committed} >= 0 AND ${t.reserved} + ${t.committed} <= ${t.capacity}`,
    ),
    check('chk_mto_window_status', sql`${t.status} IN ('OPEN', 'COMPLETED', 'CLOSED')`),
    uniqueIndex('uq_mto_windows_one_open_variant')
      .on(t.variantId)
      .where(sql`${t.status} = 'OPEN'`),
    index('idx_mto_windows_variant').on(t.variantId, t.status),
  ],
);

export const madeToOrderReservations = pgTable(
  'made_to_order_reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    windowId: uuid('window_id')
      .notNull()
      .references(() => madeToOrderWindows.id),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id),
    quantity: integer('quantity').notNull(),
    status: text('status').notNull().default('HELD'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('chk_mto_reservation_quantity', sql`${t.quantity} > 0`),
    check(
      'chk_mto_reservation_status',
      sql`${t.status} IN ('HELD', 'COMMITTED', 'RELEASED', 'EXPIRED', 'FULFILLED', 'CANCELLED')`,
    ),
    index('idx_mto_reservations_order_status').on(t.orderId, t.status),
    index('idx_mto_reservations_expiry')
      .on(t.expiresAt)
      .where(sql`${t.status} = 'HELD'`),
  ],
);

export const vendorOrders = pgTable(
  'vendor_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id),
    subOrderNumber: varchar('sub_order_number', { length: 40 }).notNull().unique(),
    fulfillmentMode: text('fulfillment_mode').notNull(),
    subtotalPaise: integer('subtotal_paise').notNull(),
    discountPaise: integer('discount_paise').notNull().default(0),
    vendorDiscountPaise: integer('vendor_discount_paise').notNull().default(0),
    commissionBps: smallint('commission_bps').notNull(),
    commissionPaise: integer('commission_paise').notNull(),
    netPayablePaise: integer('net_payable_paise').notNull(),
    paymentStatus: text('payment_status').notNull().default('PENDING'),
    fulfillmentStatus: text('fulfillment_status').notNull().default('UNFULFILLED'),
    returnClaimStatus: text('return_claim_status').notNull().default('NONE'),
    hubQcPassedAt: timestamp('hub_qc_passed_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    settlementEligibleAt: timestamp('settlement_eligible_at', { withTimezone: true }),
    settledToLedger: boolean('settled_to_ledger').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_vo_fulfillment_mode',
      sql`${t.fulfillmentMode} IN ('VENDOR_DIRECT','HUB_CONSOLIDATED','LOCAL_DELIVERY')`,
    ),
    check(
      'chk_vo_payment_status',
      sql`${t.paymentStatus} IN ('PENDING','PAID','PARTIALLY_REFUNDED','REFUNDED','FAILED','EXPIRED','PAID_REFUND_REQUIRED')`,
    ),
    check(
      'chk_vo_fulfillment_status',
      sql`${t.fulfillmentStatus} IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP','SHIPPED','DELIVERED','RTO','CANCELLED')`,
    ),
    check(
      'chk_vo_return_claim_status',
      sql`${t.returnClaimStatus} IN ('NONE','REQUESTED','UNDER_REVIEW','APPROVED_REFUND','APPROVED_REPLACEMENT','REJECTED','CLOSED')`,
    ),
    index('idx_vendor_orders_vendor').on(t.vendorId, t.fulfillmentStatus),
    index('idx_vendor_orders_settlement')
      .on(t.settlementEligibleAt)
      .where(sql`${t.fulfillmentStatus} = 'DELIVERED' AND ${t.settledToLedger} = FALSE`),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    vendorOrderId: uuid('vendor_order_id')
      .notNull()
      .references(() => vendorOrders.id),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id),
    batchId: uuid('batch_id')
      .references(() => productBatches.id),
    madeToOrderWindowId: uuid('made_to_order_window_id').references(() => madeToOrderWindows.id),
    isMadeToOrder: boolean('is_made_to_order').notNull().default(false),
    madeToOrderDispatchBySnapshot: date('made_to_order_dispatch_by_snapshot'),
    shelfLifeDaysSnapshot: integer('shelf_life_days_snapshot'),
    bundleId: uuid('bundle_id').references((): AnyPgColumn => bundles.id),
    quantity: integer('quantity').notNull(),
    productTitleSnapshot: varchar('product_title_snapshot', { length: 200 }).notNull(),
    variantLabelSnapshot: varchar('variant_label_snapshot', { length: 100 }).notNull(),
    skuSnapshot: varchar('sku_snapshot', { length: 80 }).notNull(),
    vendorNameSnapshot: varchar('vendor_name_snapshot', { length: 150 }).notNull(),
    batchCodeSnapshot: varchar('batch_code_snapshot', { length: 60 }),
    harvestDateSnapshot: date('harvest_date_snapshot'),
    hsnCode: varchar('hsn_code', { length: 20 }).notNull(),
    gstRateBps: smallint('gst_rate_bps').notNull(),
    unitPricePaise: integer('unit_price_paise').notNull(),
    discountPaise: integer('discount_paise').notNull().default(0),
    taxableValuePaise: integer('taxable_value_paise').notNull(),
    gstAmountPaise: integer('gst_amount_paise').notNull(),
    cgstPaise: integer('cgst_paise').notNull().default(0),
    sgstPaise: integer('sgst_paise').notNull().default(0),
    igstPaise: integer('igst_paise').notNull().default(0),
    lineTotalPaise: integer('line_total_paise').notNull(),
  },
  (t) => [
    check('chk_order_item_qty', sql`${t.quantity} > 0`),
    check(
      'chk_order_item_traceability',
      sql`(${t.isMadeToOrder} = TRUE AND ${t.madeToOrderWindowId} IS NOT NULL AND ${t.madeToOrderDispatchBySnapshot} IS NOT NULL) OR (${t.isMadeToOrder} = FALSE AND ${t.batchId} IS NOT NULL AND ${t.batchCodeSnapshot} IS NOT NULL AND ${t.harvestDateSnapshot} IS NOT NULL)`,
    ),
    index('idx_order_items_batch_code').on(t.batchCodeSnapshot),
  ],
);

export const claims = pgTable(
  'claims',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    vendorOrderId: uuid('vendor_order_id')
      .notNull()
      .references(() => vendorOrders.id),
    orderItemId: uuid('order_item_id').references(() => orderItems.id),
    userId: uuid('user_id').references(() => users.id),
    reason: text('reason').notNull(),
    description: text('description'),
    photoR2KeysJson: jsonb('photo_r2_keys_json')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    status: text('status').notNull().default('REQUESTED'),
    resolutionType: text('resolution_type'),
    refundAmountPaise: integer('refund_amount_paise'),
    faultParty: text('fault_party'),
    resolvedBy: uuid('resolved_by').references(() => users.id),
    resolutionNote: text('resolution_note'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_claim_reason',
      sql`${t.reason} IN ('LEAKED', 'BROKEN_GLASS', 'WRONG_ITEM', 'EXPIRED', 'MISSING_ITEM')`,
    ),
    check(
      'chk_claim_status',
      sql`${t.status} IN ('REQUESTED', 'UNDER_REVIEW', 'APPROVED_REFUND', 'APPROVED_REPLACEMENT', 'APPROVED_WALLET', 'REJECTED', 'CLOSED')`,
    ),
    check(
      'chk_claim_resolution',
      sql`${t.resolutionType} IS NULL OR ${t.resolutionType} IN ('REPLACEMENT', 'WALLET', 'RAZORPAY_REFUND')`,
    ),
    check(
      'chk_claim_fault',
      sql`${t.faultParty} IS NULL OR ${t.faultParty} IN ('VENDOR', 'COURIER', 'HUB', 'CUSTOMER')`,
    ),
  ],
);

export const invoicesAndCreditNotes = pgTable(
  'invoices_and_credit_notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentType: text('document_type').notNull(),
    documentNumber: varchar('document_number', { length: 40 }).notNull().unique(),
    fiscalYear: varchar('fiscal_year', { length: 10 }).notNull(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    vendorOrderId: uuid('vendor_order_id').references(() => vendorOrders.id),
    originalInvoiceId: uuid('original_invoice_id').references(
      (): AnyPgColumn => invoicesAndCreditNotes.id,
    ),
    destinationCountryCode: varchar('destination_country_code', { length: 2 })
      .notNull()
      .default('IN'),
    placeOfSupplyState: varchar('place_of_supply_state', { length: 100 }).notNull(),
    placeOfSupplyStateCode: char('place_of_supply_state_code', { length: 2 }),
    originState: varchar('origin_state', { length: 100 }).notNull(),
    originStateCode: char('origin_state_code', { length: 2 }).notNull().default('37'),
    iecCode: varchar('iec_code', { length: 30 }),
    lutNumber: varchar('lut_number', { length: 60 }),
    taxableTotalPaise: integer('taxable_total_paise').notNull(),
    cgstTotalPaise: integer('cgst_total_paise').notNull().default(0),
    sgstTotalPaise: integer('sgst_total_paise').notNull().default(0),
    igstTotalPaise: integer('igst_total_paise').notNull().default(0),
    grandTotalPaise: integer('grand_total_paise').notNull(),
    pdfR2Key: text('pdf_r2_key').notNull(),
    commercialInvoiceR2Key: text('commercial_invoice_r2_key'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_doc_type',
      sql`${t.documentType} IN ('TAX_INVOICE', 'EXPORT_INVOICE', 'CREDIT_NOTE')`,
    ),
  ],
);

export const refunds = pgTable(
  'refunds',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    idempotencyKey: varchar('idempotency_key', { length: 80 }).notNull().unique(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    claimId: uuid('claim_id').references(() => claims.id),
    creditNoteId: uuid('credit_note_id').references(() => invoicesAndCreditNotes.id),
    razorpayRefundId: varchar('razorpay_refund_id', { length: 100 }).unique(),
    razorpayAmountPaise: integer('razorpay_amount_paise').notNull().default(0),
    walletAmountPaise: integer('wallet_amount_paise').notNull().default(0),
    presentmentRefundMinor: integer('presentment_refund_minor'),
    refundFxVariancePaise: integer('refund_fx_variance_paise').notNull().default(0),
    status: text('status').notNull().default('INITIATED'),
    reason: varchar('reason', { length: 200 }).notNull(),
    createdBy: uuid('created_by').references(() => users.id),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'chk_refund_amounts',
      sql`${t.razorpayAmountPaise} >= 0 AND ${t.walletAmountPaise} >= 0`,
    ),
    check('chk_refund_status', sql`${t.status} IN ('INITIATED', 'PROCESSED', 'FAILED')`),
    index('idx_refunds_order').on(t.orderId),
  ],
);

export const fiscalCounters = pgTable(
  'fiscal_counters',
  {
    fiscalYear: varchar('fiscal_year', { length: 10 }).notNull(),
    documentType: text('document_type').notNull(),
    lastSeq: integer('last_seq').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.fiscalYear, t.documentType] }),
    check(
      'chk_fiscal_counter_type',
      sql`${t.documentType} IN ('TAX_INVOICE', 'EXPORT_INVOICE', 'CREDIT_NOTE')`,
    ),
  ],
);
