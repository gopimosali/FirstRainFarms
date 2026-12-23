# Module 06: Orders, Split Fulfillment, Claims & Credit Notes

## 1. Decoupled State Machines

Never compress an order into one single `status` column. Track three independent states on **both `orders` and `vendor_orders`**:

| Dimension | Allowed States |
| :--- | :--- |
| **`payment_status`** | `PENDING`, `PAID`, `PARTIALLY_REFUNDED`, `REFUNDED`, `FAILED`, `EXPIRED`, `PAID_REFUND_REQUIRED` |
| **`fulfillment_status`** | `UNFULFILLED`, `BATCHED_FOR_EXPORT`, `PACKING`, `READY_TO_SHIP`, `PARTIALLY_SHIPPED`, `SHIPPED`, `DELIVERED`, `RTO`, `CANCELLED` |
| **`return_claim_status`** | `NONE`, `REQUESTED`, `UNDER_REVIEW`, `APPROVED_REFUND`, `APPROVED_REPLACEMENT`, `REJECTED`, `CLOSED` |

A parent order rolls up its child `vendor_orders` cleanly (e.g., `PAID` + `PARTIALLY_SHIPPED` + `REQUESTED` when Vendor A shipped ghee, Vendor B is still packing turmeric, and a customer reported a leaked pickle jar).

Made-to-order lines remain unbatched only between payment and vendor harvest. The vendor must record the real harvest batch before the order can be dispatched. Admin manual dispatch rejects paid orders containing any made-to-order item without a batch. A full refund before harvest cancels the committed capacity reservation; after harvest, the real batch and its traceability remain intact.

---

## 2. Database Schema (PostgreSQL / Supabase)

```sql
CREATE TABLE orders (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number             VARCHAR(30) UNIQUE NOT NULL, -- e.g. FRF-2026-000142
  idempotency_key          VARCHAR(80) UNIQUE NOT NULL,
  source                   TEXT NOT NULL DEFAULT 'WEB'
                             CHECK (source IN ('WEB', 'WHATSAPP_ASSISTED', 'CORPORATE_GIFTING')),
  attribution_json         JSONB NULL,                  -- { utm_source, utm_medium, utm_campaign, creator_code }
  user_id                  UUID NULL REFERENCES users(id),
  customer_name            VARCHAR(150) NOT NULL,
  customer_email           TEXT NULL,                   -- Optional for phone-only shoppers
  customer_phone_e164      VARCHAR(20) NOT NULL,
  shipping_address_json    JSONB NOT NULL,
  billing_address_json     JSONB NULL,
  is_export                BOOLEAN NOT NULL DEFAULT FALSE,
  destination_country_code VARCHAR(2) NOT NULL DEFAULT 'IN',
  export_batch_id          UUID NULL REFERENCES export_dispatch_batches(id),
  incoterm                 TEXT NULL CHECK (incoterm IN ('DDU', 'DDP')),
  presentment_currency     VARCHAR(3) NOT NULL DEFAULT 'INR',
  presentment_total_minor  INTEGER NULL,                -- e.g. 8500 = $85.00 USD; NULL when INR
  fx_rate_snapshot         NUMERIC(12,6) NULL,          -- INR per 1 unit of presentment_currency
  is_gift                  BOOLEAN NOT NULL DEFAULT FALSE,
  gift_message             VARCHAR(300) NULL,
  subtotal_paise           INTEGER NOT NULL,
  discount_paise           INTEGER NOT NULL DEFAULT 0,
  shipping_fee_paise       INTEGER NOT NULL DEFAULT 0,
  shipping_gst_rate_bps    SMALLINT NOT NULL DEFAULT 0,
  shipping_tax_paise       INTEGER NOT NULL DEFAULT 0,
  wallet_used_paise        INTEGER NOT NULL DEFAULT 0,
  tax_total_paise          INTEGER NOT NULL,
  grand_total_paise        INTEGER NOT NULL,
  amount_due_paise         INTEGER NOT NULL,            -- grand_total_paise - wallet_used_paise (charged via Razorpay)
  refunded_total_paise     INTEGER NOT NULL DEFAULT 0,
  has_active_dispute       BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE during open Razorpay chargeback
  coupon_code_snapshot     VARCHAR(50) NULL,
  razorpay_order_id        VARCHAR(100) UNIQUE NULL,
  razorpay_payment_id      VARCHAR(100) UNIQUE NULL,
  payment_method           VARCHAR(40) NULL,            -- 'UPI', 'CARD', 'NETBANKING', 'WALLET'
  payment_status           TEXT NOT NULL DEFAULT 'PENDING'
                             CHECK (payment_status IN (
                               'PENDING','PAID','PARTIALLY_REFUNDED','REFUNDED',
                               'FAILED','EXPIRED','PAID_REFUND_REQUIRED'
                             )),
  fulfillment_status       TEXT NOT NULL DEFAULT 'UNFULFILLED'
                             CHECK (fulfillment_status IN (
                               'UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP',
                               'PARTIALLY_SHIPPED','SHIPPED','DELIVERED','RTO','CANCELLED'
                             )),
  return_claim_status      TEXT NOT NULL DEFAULT 'NONE'
                             CHECK (return_claim_status IN (
                               'NONE','REQUESTED','UNDER_REVIEW','APPROVED_REFUND',
                               'APPROVED_REPLACEMENT','REJECTED','CLOSED'
                             )),
  paid_at                  TIMESTAMPTZ NULL,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_orders_user_id ON orders(user_id);
CREATE INDEX idx_orders_phone ON orders(customer_phone_e164);

CREATE TABLE vendor_orders (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id               UUID NOT NULL REFERENCES orders(id),
  vendor_id              UUID NOT NULL REFERENCES vendors(id),
  sub_order_number       VARCHAR(40) UNIQUE NOT NULL,
  fulfillment_mode       TEXT NOT NULL
                           CHECK (fulfillment_mode IN ('VENDOR_DIRECT','HUB_CONSOLIDATED','LOCAL_DELIVERY')),
  subtotal_paise         INTEGER NOT NULL,
  discount_paise         INTEGER NOT NULL DEFAULT 0,
  vendor_discount_paise  INTEGER NOT NULL DEFAULT 0, -- Only vendor-funded discounts
  commission_bps         SMALLINT NOT NULL,
  commission_paise       INTEGER NOT NULL,
  net_payable_paise      INTEGER NOT NULL,
  payment_status         TEXT NOT NULL DEFAULT 'PENDING'
                           CHECK (payment_status IN (
                             'PENDING','PAID','PARTIALLY_REFUNDED','REFUNDED',
                             'FAILED','EXPIRED','PAID_REFUND_REQUIRED'
                           )),
  fulfillment_status     TEXT NOT NULL DEFAULT 'UNFULFILLED'
                           CHECK (fulfillment_status IN (
                             'UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP',
                             'SHIPPED','DELIVERED','RTO','CANCELLED'
                           )),
  return_claim_status    TEXT NOT NULL DEFAULT 'NONE'
                           CHECK (return_claim_status IN (
                             'NONE','REQUESTED','UNDER_REVIEW','APPROVED_REFUND',
                             'APPROVED_REPLACEMENT','REJECTED','CLOSED'
                           )),
  hub_qc_passed_at       TIMESTAMPTZ NULL, -- Used to settle village vendors early on export orders
  delivered_at           TIMESTAMPTZ NULL,
  settlement_eligible_at TIMESTAMPTZ NULL, -- delivered_at + 48h claim window
  settled_to_ledger      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_vendor_orders_vendor ON vendor_orders(vendor_id, fulfillment_status);
CREATE INDEX idx_vendor_orders_settlement ON vendor_orders(settlement_eligible_at)
  WHERE fulfillment_status = 'DELIVERED' AND settled_to_ledger = FALSE;

CREATE TABLE order_items (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id                UUID NOT NULL REFERENCES orders(id),
  vendor_order_id         UUID NOT NULL REFERENCES vendor_orders(id),
  product_id              UUID NOT NULL REFERENCES products(id),
  variant_id              UUID NOT NULL REFERENCES product_variants(id),
  batch_id                UUID NOT NULL REFERENCES product_batches(id),
  bundle_id               UUID NULL REFERENCES bundles(id), -- Set when expanded from a virtual bundle
  quantity                INTEGER NOT NULL CHECK (quantity > 0),
  product_title_snapshot  VARCHAR(200) NOT NULL,
  variant_label_snapshot  VARCHAR(100) NOT NULL,
  sku_snapshot            VARCHAR(80) NOT NULL,
  vendor_name_snapshot    VARCHAR(150) NOT NULL,
  batch_code_snapshot     VARCHAR(60) NOT NULL,
  harvest_date_snapshot   DATE NOT NULL,
  hsn_code                VARCHAR(20) NOT NULL,
  gst_rate_bps            SMALLINT NOT NULL,
  unit_price_paise        INTEGER NOT NULL,
  discount_paise          INTEGER NOT NULL DEFAULT 0, -- Proportional coupon allocation
  taxable_value_paise     INTEGER NOT NULL,
  gst_amount_paise        INTEGER NOT NULL,
  cgst_paise              INTEGER NOT NULL DEFAULT 0,
  sgst_paise              INTEGER NOT NULL DEFAULT 0,
  igst_paise              INTEGER NOT NULL DEFAULT 0,
  line_total_paise        INTEGER NOT NULL
);

CREATE INDEX idx_order_items_batch_code ON order_items(batch_code_snapshot);

CREATE TABLE claims (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id             UUID NOT NULL REFERENCES orders(id),
  vendor_order_id      UUID NOT NULL REFERENCES vendor_orders(id),
  order_item_id        UUID NULL REFERENCES order_items(id),
  user_id              UUID NULL REFERENCES users(id),
  reason               TEXT NOT NULL CHECK (reason IN (
                         'LEAKED', 'BROKEN_GLASS', 'WRONG_ITEM', 'EXPIRED', 'MISSING_ITEM'
                       )),
  description          TEXT NULL,
  photo_r2_keys_json   JSONB NOT NULL DEFAULT '[]'::jsonb, -- Private R2 object keys
  status               TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN (
                         'REQUESTED', 'UNDER_REVIEW', 'APPROVED_REFUND',
                         'APPROVED_REPLACEMENT', 'APPROVED_WALLET', 'REJECTED', 'CLOSED'
                       )),
  resolution_type      TEXT NULL CHECK (resolution_type IN ('REPLACEMENT', 'WALLET', 'RAZORPAY_REFUND')),
  refund_amount_paise  INTEGER NULL,
  fault_party          TEXT NULL CHECK (fault_party IN ('VENDOR', 'COURIER', 'HUB', 'CUSTOMER')),
  resolved_by          UUID NULL REFERENCES users(id),
  resolution_note      TEXT NULL,
  resolved_at          TIMESTAMPTZ NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE invoices_and_credit_notes (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_type            TEXT NOT NULL CHECK (document_type IN ('TAX_INVOICE', 'EXPORT_INVOICE', 'CREDIT_NOTE')),
  document_number          VARCHAR(40) UNIQUE NOT NULL, -- e.g. FRF/26-27/00001, FRF-EXP/26-27/00001, FRF-CN/26-27/00001
  fiscal_year              VARCHAR(10) NOT NULL,        -- e.g. '26-27'
  order_id                 UUID NOT NULL REFERENCES orders(id),
  vendor_order_id          UUID NULL REFERENCES vendor_orders(id),
  original_invoice_id      UUID NULL REFERENCES invoices_and_credit_notes(id), -- Required for CREDIT_NOTE
  destination_country_code VARCHAR(2) NOT NULL DEFAULT 'IN',
  place_of_supply_state    VARCHAR(100) NOT NULL,       -- 'EXPORT' for overseas orders
  origin_state             VARCHAR(100) NOT NULL,
  iec_code                 VARCHAR(30) NULL,            -- Populated for EXPORT_INVOICE
  lut_number               VARCHAR(60) NULL,            -- Annual GST LUT ARN for zero-rated export
  taxable_total_paise      INTEGER NOT NULL,
  cgst_total_paise         INTEGER NOT NULL DEFAULT 0,
  sgst_total_paise         INTEGER NOT NULL DEFAULT 0,
  igst_total_paise         INTEGER NOT NULL DEFAULT 0,
  grand_total_paise        INTEGER NOT NULL,
  pdf_r2_key               TEXT NOT NULL,               -- Private R2 bucket key
  commercial_invoice_r2_key TEXT NULL,                  -- Private R2 Commercial Invoice + Packing List PDF (exports)
  issued_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent refund execution ledger (prevents double-refunds & tracks Wallet + Razorpay waterfall)
CREATE TABLE refunds (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key          VARCHAR(80) UNIQUE NOT NULL,
  order_id                 UUID NOT NULL REFERENCES orders(id),
  claim_id                 UUID NULL REFERENCES claims(id),
  credit_note_id           UUID NULL REFERENCES invoices_and_credit_notes(id),
  razorpay_refund_id       VARCHAR(100) UNIQUE NULL,
  razorpay_amount_paise    INTEGER NOT NULL DEFAULT 0 CHECK (razorpay_amount_paise >= 0),
  wallet_amount_paise      INTEGER NOT NULL DEFAULT 0 CHECK (wallet_amount_paise >= 0),
  presentment_refund_minor INTEGER NULL,                -- Foreign currency refund minor units (exports)
  refund_fx_variance_paise INTEGER NOT NULL DEFAULT 0,  -- INR settlement diff caused by FX drift on intl refunds
  status                   TEXT NOT NULL DEFAULT 'INITIATED'
                             CHECK (status IN ('INITIATED', 'PROCESSED', 'FAILED')),
  reason                   VARCHAR(200) NOT NULL,
  created_by               UUID NULL REFERENCES users(id),
  processed_at             TIMESTAMPTZ NULL,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_refunds_order ON refunds(order_id);
```

---

## 3. Breakage / Leakage Claims & Replacements

Glass jars of ghee, oils, and pickles require a streamlined claim workflow:
1. Customer opens an order in `/(store)/account/orders/[id]` within 48 hours of delivery and uploads 1–3 photos straight to the **private R2 bucket** via presigned PUT URL.
2. Creates a `claims` row surfaced in Admin's Support Queue (`claims:resolve`), updating `vendor_orders.return_claim_status` and parent `orders.return_claim_status` to `'REQUESTED'` (which automatically pauses the 48h vendor settlement cron for that sub-order).
3. No auto-refunds without human review. Support chooses one of three resolutions:
   - **Replacement Reshipment (Domestic Only):** Creates a new `shipments` row with `is_replacement = TRUE` and atomically reserves replacement FEFO batch stock. *(For **international orders**, never air-ship a standalone replacement jar—resolve via partial refund, First Rain Wallet credit, or free inclusion in the buyer's next weekly order.)*
   - **First Rain Wallet Credit:** Instant credit in `customer_wallet_entries` (`CLAIM_CREDIT` + optional ₹25 `GOODWILL_BONUS`).
   - **Razorpay / Split Partial or Full Refund (Deterministic Waterfall):** Insert an idempotent `refunds` row (`idempotency_key`) for the exact `order_items.line_total_paise` (already net of proportional discount). Apply a deterministic **Refund Waterfall**: refund up to `(orders.amount_due_paise - already_refunded_razorpay)` via Razorpay Refunds API first, and credit any remaining refund amount back to `customer_wallet_entries` (so wallet-assisted orders never fail Razorpay's captured-amount limit). Generate an immutable **GST Credit Note** in `invoices_and_credit_notes` linked to `original_invoice_id`, and post a `REFUND_CLAWBACK` entry to `vendor_ledger_entries` (only when `fault_party = 'VENDOR'`).

---

## 4. Pre-Dispatch Self-Service, Draft Orders & Vendor Suspension

- **Self-Service Pre-Dispatch Window:** While `fulfillment_status IN ('UNFULFILLED', 'BATCHED_FOR_EXPORT')` (before `PACKING` or weekly export `LOCKED` cutoff), customers can edit street/landmark/phone within the **same state & country** (so GST/export math never shifts) or cancel in one click (atomically releasing stock + refunding via `refunds` waterfall without creating unnecessary GST Credit Notes since statutory GST invoicing occurs at dispatch).
- **WhatsApp & Corporate Draft Orders:** `SUPPORT`/`OPS_STAFF` can create `orders` with `source = 'WHATSAPP_ASSISTED'` or `'CORPORATE_GIFTING'` and send a Razorpay Payment Link so phone/WhatsApp/bulk orders flow through the exact same FEFO, invoice, and ledger pipeline.
- **Vendor Suspended Mid-Order:** If an admin suspends a vendor (or their FSSAI certificate expires):
  - Immediately hide their catalog from `/(store)` and block new checkouts.
  - Existing `PAID` `vendor_orders` remain accessible to `OPS_STAFF` so they can either complete hub fulfillment or issue clean refunds.
