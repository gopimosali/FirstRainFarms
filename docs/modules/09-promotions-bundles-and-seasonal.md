# Module 09: Promotions, Bundles & Seasonal Campaigns

## 1. Reusable Seasonal & Promotional Engine

Food brands depend on harvest windows (fresh turmeric, new-crop millets, summer pickles) and Indian festivals (Diwali, Sankranti, Ugadi, Onam). Model this via five clean tables so marketing launches never require code deployments:

```sql
CREATE TABLE campaigns (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              VARCHAR(120) UNIQUE NOT NULL, -- '/collections/sankranti-harvest'
  name              VARCHAR(150) NOT NULL,
  hero_headline     VARCHAR(200) NOT NULL,
  hero_subcopy      VARCHAR(300) NULL,
  theme_banner_url  TEXT NULL,                    -- Public R2 CDN URL
  starts_at         TIMESTAMPTZ NOT NULL,
  ends_at           TIMESTAMPTZ NOT NULL,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE promotions (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id          UUID NULL REFERENCES campaigns(id),
  code                 VARCHAR(50) UNIQUE NULL,   -- NULL = auto-applied offer; store UPPERCASE
  type                 TEXT NOT NULL CHECK (type IN (
                         'PERCENT_OFF', 'FLAT_OFF', 'FREE_SHIPPING', 'BXGY', 'TIERED_GIFT'
                       )),
  value                INTEGER NOT NULL,          -- bps for PERCENT_OFF, paise for FLAT_OFF
  min_cart_paise       INTEGER NOT NULL DEFAULT 0,
  max_discount_paise   INTEGER NULL,
  scope                TEXT NOT NULL DEFAULT 'ALL'
                         CHECK (scope IN ('ALL', 'CATEGORY', 'PRODUCT', 'VENDOR')),
  scope_ids_json       JSONB NULL,
  funded_by            TEXT NOT NULL DEFAULT 'PLATFORM'
                         CHECK (funded_by IN ('PLATFORM', 'VENDOR')),
  stackable            BOOLEAN NOT NULL DEFAULT FALSE, -- Non-stackable by default
  usage_limit_total    INTEGER NULL,
  current_uses         INTEGER NOT NULL DEFAULT 0,
  usage_limit_per_user INTEGER NULL,
  starts_at            TIMESTAMPTZ NOT NULL,
  ends_at              TIMESTAMPTZ NOT NULL,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Tracks per-user & per-order coupon redemptions atomically (prevents flash-sale over-redemption)
CREATE TABLE promotion_redemptions (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  promotion_id       UUID NOT NULL REFERENCES promotions(id),
  order_id           UUID UNIQUE NOT NULL REFERENCES orders(id),
  user_id            UUID NULL REFERENCES users(id),
  customer_phone_e164 VARCHAR(20) NOT NULL,       -- Enforces per-user limit even for guest checkout
  discount_paise     INTEGER NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_promo_redemptions_lookup
  ON promotion_redemptions(promotion_id, customer_phone_e164);

CREATE TABLE bundles (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_variant_id UUID UNIQUE NOT NULL REFERENCES product_variants(id), -- Virtual SKU in catalog
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE bundle_items (
  bundle_id            UUID NOT NULL REFERENCES bundles(id) ON DELETE CASCADE,
  component_variant_id UUID NOT NULL REFERENCES product_variants(id),
  quantity             INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  PRIMARY KEY (bundle_id, component_variant_id)
);
```

---

## 2. Critical Business Rules

- **Non-Stackable Default:** `stackable = FALSE` prevents customers from combining a festival coupon + first-order discount + gift promo into a negative-margin order.
- **Atomic Coupon Usage Limits:** Inside the checkout transaction, execute:
  ```sql
  UPDATE promotions
  SET current_uses = current_uses + 1
  WHERE id = $1
    AND is_active = TRUE
    AND NOW() BETWEEN starts_at AND ends_at
    AND (usage_limit_total IS NULL OR current_uses < usage_limit_total)
  RETURNING id;
  ```
  Verify `rows.length === 1` and check `usage_limit_per_user` against `promotion_redemptions` (keyed by `user_id` or `customer_phone_e164` for guest checkout). If the order expires unpaid, `/api/cron/release-reservations` voids the redemption and decrements `current_uses`.
- **Platform vs. Vendor Funding:** `funded_by` tells the settlement engine whether to absorb the discount as platform marketing spend (`PLATFORM`) or record it on `vendor_orders.vendor_discount_paise` to deduct from the producer's net payout (`VENDOR`).
- **Atomic Bundle Reservations & Component Expansion:** When a shopper buys a *Village Pantry Starter Pack* or *Diwali Gift Box*, checkout resolves `bundle_items`, **atomically reserves FEFO stock across every component variant** inside one PostgreSQL transaction, and **expands the bundle into component `order_items` rows** (tagged with `bundle_id`, allocating the bundle's sale price proportionally by component `sale_price_paise` with remainder on the largest component). This guarantees exact multi-vendor splits, mixed HSN/GST compliance (e.g., 0% grains + 5% spices + 12% ghee in one box), and per-jar batch traceability.
- **Free Shipping Progress Bar:** Compute `Math.max(0, freeAbovePaise - cartSubtotalPaise)` live in the cart drawer to boost AOV without discounting margins.
- **Corporate & Festival Gifting Mode:** Cart toggle *"Is this a gift?"* hides prices on the printed packing slip and includes a printed gift message card; a dedicated `/gifting` inquiry form captures bulk wedding/corporate Diwali leads.
