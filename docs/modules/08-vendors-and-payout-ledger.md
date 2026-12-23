# Module 08: Vendors, Compliance & Double-Entry Payout Ledger

## 1. Brand Model, Seller of Record & Vendor Compliance

- **First Rain Farms as Sole Seller of Record (`PRINCIPAL_INVENTORY` Default):** Verified village farmers and artisan producers onboard and supply under the **First Rain Farms** brand umbrella (First Rain vets quality, grants brand approval, procures/settles stock via `vendor_ledger_entries`, and sells to domestic & international customers under First Rain Farms' single GSTIN with one clean GST or LUT Export Invoice).
  - Producer farm stories, village origins, and batch codes stay prominently displayed on PDPs and `/batch/[batchCode]` (*"Grown/Crafted by [Village Producer] for First Rain Farms"*).
  - This cleanly lets unregistered small village farmers (`gstin IS NULL`) supply pan-India and export orders legally without triggering Section 24(ix) inter-state ECO GSTIN restrictions or Section 52 TCS filings on Day 1.
  - If an independent GST-registered partner brand ever opts into third-party marketplace mode later (`tax_model = 'MARKETPLACE_ECO'`), the database enforces `CHECK (tax_model != 'MARKETPLACE_ECO' OR gstin IS NOT NULL)` and applies per-vendor invoicing + Section 52 GST TCS (50 bps) / Section 194-O TDS (10 bps).

Each village producer or cooperative has a `vendors` record storing:
- Business/farm name, village/district/state origin story (displayed on PDPs and `/batch/[batchCode]`).
- Pickup address & PIN code, `fulfillment_mode` (`VENDOR_DIRECT` | `HUB_CONSOLIDATED` | `LOCAL_DELIVERY`).
- **FSSAI Ownership (First Rain Farms Platform License):** Because First Rain Farms is the sole Seller of Record & Food Business Operator (`PRINCIPAL_INVENTORY`) sourcing harvests from village farmers and farmer groups, **First Rain Farms holds the platform-level 14-digit FSSAI license** in **Admin → Store Settings** (`storefront_settings` key `platform_compliance`, with optional per-product override in `products.fssai_license_no` for secondary hubs or co-packers).
  - Village farmers and collectives do **not** need individual FSSAI licenses and are **never gated at checkout** on vendor FSSAI fields. `vendors.fssai_license_no`, `fssai_expires_at`, and `fssai_doc_r2_key` remain strictly optional (nullable) for any licensed mill or FPO that holds its own registration.
  - Daily `cron.expiry_alerts` monitors First Rain Farms' own platform FSSAI license expiry 30 days ahead (alerting `support_email`) and also flags any optional producer license expiring within 30 days.
- Producer margin / platform share in basis points (`commission_bps`, e.g., `1500` = 15%).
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
  tax_model         TEXT NOT NULL DEFAULT 'PRINCIPAL_INVENTORY'
                      CHECK (tax_model IN ('PRINCIPAL_INVENTORY', 'MARKETPLACE_ECO')),
  gstin             VARCHAR(20) NULL,
  fssai_license_no  VARCHAR(30) NULL,           -- Optional: only if supplier is a licensed mill/FPO (FRF holds platform FSSAI in storefront_settings)
  fssai_expires_at  DATE NULL,                  -- Optional producer license expiry
  fssai_doc_r2_key  TEXT NULL,                  -- Optional private R2 bucket key
  commission_bps    SMALLINT NOT NULL DEFAULT 1500 CHECK (commission_bps >= 0 AND commission_bps <= 5000),
  status            TEXT NOT NULL DEFAULT 'PENDING_APPROVAL'
                      CHECK (status IN ('PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'ARCHIVED')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_eco_requires_gstin CHECK (tax_model != 'MARKETPLACE_ECO' OR gstin IS NOT NULL)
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
  idempotency_key    VARCHAR(80) UNIQUE NOT NULL,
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
                    'DISPUTE_HOLD',        -- (-) Temporary freeze on open Razorpay chargeback
                    'ADJUSTMENT',          -- (+/-) Manual admin correction with reason
                    'PAYOUT_SETTLEMENT'    -- (-) Bank/UPI transfer with UTR
                  )),
  amount_paise    BIGINT NOT NULL,         -- Signed integer (+ credit, - debit)
  note            VARCHAR(255) NULL,
  created_by      UUID NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_vendor_ledger_vendor ON vendor_ledger_entries(vendor_id, created_at DESC);

-- Hard DB idempotency guard: a vendor_order can never be settled twice
CREATE UNIQUE INDEX uq_vendor_ledger_settlement
  ON vendor_ledger_entries(vendor_order_id, entry_type)
  WHERE vendor_order_id IS NOT NULL
    AND entry_type IN ('ORDER_CREDIT', 'PLATFORM_COMMISSION', 'TCS_DEDUCTION', 'TDS_DEDUCTION');
```

---

## 3. Settlement Lifecycle

1. **Accrued (Pending Window):** Order is `PAID` and `SHIPPED`/`DELIVERED`, but still inside the 48-hour food breakage/leakage claim window. Shown in Vendor Portal as *Pending Settlement*.
2. **Payable Credit (Inngest Cron Job):** `cron.settle_delivered_orders` runs every 2 hours (in `LIMIT 50` batches). Inside a transaction (`FOR UPDATE SKIP LOCKED`), for every eligible `vendor_order` where `settled_to_ledger = FALSE` and `orders.has_active_dispute = FALSE`:
   - **Domestic orders:** `fulfillment_status = 'DELIVERED'`, `settlement_eligible_at <= NOW()`, and `return_claim_status IN ('NONE', 'REJECTED')`.
   - **International weekly export orders:** `orders.is_export = TRUE` and `vendor_orders.hub_qc_passed_at IS NOT NULL` (First Rain Farms acts as Seller & Exporter of Record and settles small village farmers upon hub intake QC rather than making them wait 2–3 weeks for international customs & delivery).
   - Posts `+ ORDER_CREDIT` (subtotal net of `vendor_discount_paise`, ignoring platform-funded coupons) and `- PLATFORM_COMMISSION` (plus any applicable `SHIPPING_DEDUCTION`, or `TCS_DEDUCTION`/`TDS_DEDUCTION` if `tax_model = 'MARKETPLACE_ECO'`) to `vendor_ledger_entries` (guarded by `uq_vendor_ledger_settlement`).
   - Sets `settled_to_ledger = TRUE`.
3. **Phase 1–2 Payouts (Weekly UTR Batches with Row Lock):** Finance (with `payouts:execute` + 2FA in Phase 2) calls `POST /api/admin/payouts/execute` with an `idempotency_key`. Inside a PostgreSQL transaction:
   - Lock the vendor row (`SELECT id FROM vendors WHERE id = $1 FOR UPDATE`) so two concurrent Finance staff can never double-pay the same balance.
   - Verify `vendor_payout_accounts.bank_verified = TRUE` and compute payable balance `COALESCE(SUM(amount_paise), 0) > 0`.
   - Create `vendor_payout_batches`, record the unique **UTR reference**, post `- PAYOUT_SETTLEMENT`, generate a downloadable PDF payout statement in private R2, and log an `audit_logs` entry.
4. **Phase 3 Payouts (Scale):** Enable **Razorpay Route** linked accounts (`vendor_payout_accounts.razorpay_account_id`) for automated split settlements once monthly GMV justifies the onboarding overhead.
