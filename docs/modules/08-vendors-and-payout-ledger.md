# Module 08: Vendors, Compliance & Double-Entry Payout Ledger

## 1. Vendor Onboarding, Compliance & FSSAI Auto-Gate

Each village producer or cooperative has a `vendors` record storing:
- Business/farm name, village/district/state origin story (displayed on PDPs and `/batch/[batchCode]`).
- Pickup address & PIN code, `fulfillment_mode` (`VENDOR_DIRECT` | `HUB_CONSOLIDATED` | `LOCAL_DELIVERY`).
- **FSSAI Registration/License Number** + `fssai_expires_at` + private R2 document key.
  - **FSSAI Hard-Gate:** Daily `/api/cron/expiry-alerts` alerts Admin & Vendor when FSSAI expires in `<30` days. If `fssai_expires_at < CURRENT_DATE`, automatically exclude the vendor's products from storefront visibility and new checkouts until Admin verifies and approves a renewed certificate (existing `PAID` sub-orders remain fulfillable/refundable by Ops).
- **GST & Indian ECO Tax Model:** Track `gstin` (nullable for exempt small village farmers) and `tax_model` (`MARKETPLACE_ECO` vs. `PRINCIPAL_INVENTORY`) so finance can apply **Section 52 GST TCS (50 bps = 0.5%)** for GST-registered marketplace vendors and **Section 194-O Income Tax TDS (10 bps = 0.1%)** once statutory thresholds apply.
- Commission rate in basis points (`commission_bps`, e.g., `1500` = 15%).
- KYC & bank/UPI payout details (`vendor_payout_accounts`). **Rule:** Any bank/UPI edit by a vendor automatically flips `bank_verified = FALSE` and blocks payouts until re-verified by `SUPER_ADMIN` / `FINANCE_STAFF`.

---

## 2. Database Schema (PostgreSQL / Supabase)

A vendor's payable balance is **never** stored as a mutable column; it is always `COALESCE(SUM(amount_paise), 0)` across `vendor_ledger_entries`:

```sql
CREATE TABLE vendors (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              VARCHAR(120) UNIQUE NOT NULL,
  business_name     VARCHAR(180) NOT NULL,
  contact_name      VARCHAR(150) NOT NULL,
  contact_email     TEXT NOT NULL,
  contact_phone     VARCHAR(20) NOT NULL,
  village           VARCHAR(120) NOT NULL,
  district          VARCHAR(120) NOT NULL,
  state             VARCHAR(100) NOT NULL,
  pickup_pincode    VARCHAR(10) NOT NULL,
  pickup_address    JSONB NOT NULL,
  origin_story_md   TEXT NULL,
  hero_image_url    TEXT NULL,                  -- Public R2 CDN URL
  fulfillment_mode  TEXT NOT NULL DEFAULT 'HUB_CONSOLIDATED'
                      CHECK (fulfillment_mode IN ('VENDOR_DIRECT', 'HUB_CONSOLIDATED', 'LOCAL_DELIVERY')),
  tax_model         TEXT NOT NULL DEFAULT 'MARKETPLACE_ECO'
                      CHECK (tax_model IN ('MARKETPLACE_ECO', 'PRINCIPAL_INVENTORY')),
  gstin             VARCHAR(20) NULL,
  fssai_license_no  VARCHAR(30) NOT NULL,
  fssai_expires_at  DATE NOT NULL,
  fssai_doc_r2_key  TEXT NOT NULL,              -- Private R2 bucket key
  commission_bps    SMALLINT NOT NULL DEFAULT 1500 CHECK (commission_bps >= 0 AND commission_bps <= 5000),
  status            TEXT NOT NULL DEFAULT 'PENDING_APPROVAL'
                      CHECK (status IN ('PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'ARCHIVED')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vendor_payout_accounts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id           UUID UNIQUE NOT NULL REFERENCES vendors(id),
  account_holder_name VARCHAR(150) NOT NULL,
  bank_name           VARCHAR(120) NULL,
  account_number_last4 VARCHAR(4) NULL,
  account_number_enc  TEXT NULL,                -- App-encrypted bank account number
  ifsc_code           VARCHAR(20) NULL,
  upi_id              VARCHAR(100) NULL,
  cancelled_cheque_r2_key TEXT NULL,            -- Private R2 bucket key
  razorpay_account_id VARCHAR(100) NULL,        -- Phase 3 Razorpay Route linked account
  bank_verified       BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by         UUID NULL REFERENCES users(id),
  verified_at         TIMESTAMPTZ NULL,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vendor_payout_batches (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id          UUID NOT NULL REFERENCES vendors(id),
  total_amount_paise BIGINT NOT NULL CHECK (total_amount_paise > 0),
  status             TEXT NOT NULL DEFAULT 'DRAFT'
                       CHECK (status IN ('DRAFT', 'PROCESSING', 'PAID', 'FAILED')),
  utr_reference      VARCHAR(100) UNIQUE NULL,
  statement_r2_key   TEXT NULL,                 -- Private R2 PDF statement key
  executed_by        UUID NOT NULL REFERENCES users(id),
  paid_at            TIMESTAMPTZ NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vendor_ledger_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id       UUID NOT NULL REFERENCES vendors(id),
  vendor_order_id UUID NULL REFERENCES vendor_orders(id),
  payout_batch_id UUID NULL REFERENCES vendor_payout_batches(id),
  entry_type      TEXT NOT NULL CHECK (entry_type IN (
                    'ORDER_CREDIT',        -- (+) Item subtotal net of vendor-funded discount
                    'PLATFORM_COMMISSION', -- (-) Platform commission
                    'SHIPPING_DEDUCTION',  -- (-) If vendor shares freight
                    'TCS_DEDUCTION',       -- (-) Section 52 GST TCS (50 bps when applicable)
                    'TDS_DEDUCTION',       -- (-) Section 194-O Income Tax TDS (10 bps when applicable)
                    'REFUND_CLAWBACK',     -- (-) Damaged/refunded item clawback (vendor fault)
                    'ADJUSTMENT',          -- (+/-) Manual admin correction with reason
                    'PAYOUT_SETTLEMENT'    -- (-) Bank/UPI transfer with UTR
                  )),
  amount_paise    BIGINT NOT NULL,         -- Signed integer (+ credit, - debit)
  note            VARCHAR(255) NULL,
  created_by      UUID NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_vendor_ledger_vendor ON vendor_ledger_entries(vendor_id, created_at DESC);
```

---

## 3. Settlement Lifecycle

1. **Accrued (Pending Window):** Order is `PAID` and `SHIPPED`/`DELIVERED`, but still inside the 48-hour food breakage/leakage claim window. Shown in Vendor Portal as *Pending Settlement*.
2. **Payable Credit (Cron Job):** `/api/cron/settle-delivered-orders` runs every 2 hours. Inside a transaction (`FOR UPDATE SKIP LOCKED`), for every eligible `vendor_order` where `settled_to_ledger = FALSE`:
   - **Domestic orders:** `fulfillment_status = 'DELIVERED'`, `settlement_eligible_at <= NOW()`, and `return_claim_status IN ('NONE', 'REJECTED')`.
   - **International weekly export orders:** `orders.is_export = TRUE` and `vendor_orders.hub_qc_passed_at IS NOT NULL` (First Rain Farms acts as Exporter of Record and settles small village farmers upon hub intake QC rather than making them wait 2–3 weeks for international customs & delivery).
   - Posts `+ ORDER_CREDIT` (subtotal net of `vendor_discount_paise`, ignoring platform-funded coupons) and `- PLATFORM_COMMISSION` (plus any applicable `SHIPPING_DEDUCTION`, `TCS_DEDUCTION`, or `TDS_DEDUCTION`) to `vendor_ledger_entries`.
   - Sets `settled_to_ledger = TRUE`.
3. **Phase 1–2 Payouts (Weekly UTR Batches):** Finance (with `payouts:execute` + 2FA in Phase 2) creates a payout batch in `/(admin)/admin/finance` (blocked if `vendor_payout_accounts.bank_verified = FALSE`), transfers funds via bank/UPI, records the unique **UTR reference**, posts `- PAYOUT_SETTLEMENT`, generates a downloadable PDF payout statement in private R2, and logs an `audit_logs` entry.
4. **Phase 3 Payouts (Scale):** Enable **Razorpay Route** linked accounts (`vendor_payout_accounts.razorpay_account_id`) for automated split settlements once monthly GMV justifies the onboarding overhead.
