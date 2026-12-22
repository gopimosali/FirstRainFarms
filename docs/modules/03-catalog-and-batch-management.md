# Module 03: Catalog, Variants & Harvest Batch Management

## 1. Domain Model

Food products at First Rain Farms have three distinct layers:
1. **`products`** — Conceptual item (e.g., *Salem Heirloom Turmeric Powder*, *A2 Bilona Cow Ghee*), linked to a `vendor_id` and `category_id`.
2. **`product_variants`** — Purchasable SKUs (e.g., `100g Trial Pack`, `250g Glass Jar`, `500g Glass Jar`, `1kg Value Pack`) with price in paise, GST metadata, physical dimensions/weight, and shipping profile.
3. **`product_batches`** — Physical farm harvest or small-batch production runs with `batch_code`, `harvest_date`, `packed_date`, `expiry_date`, lab purity report PDF (Cloudflare R2 URL), and FEFO stock counts.

The Admin and Vendor **Create Product** editors guide single-pack products through General, Product Details, Price, Delivery & Shipping, and Photos. Use **More settings** for additional pack sizes, opening stock, SKU overrides, SEO, and advanced settings. Choose a category and, as an admin, a producer when more than one is available. The producer selection fills the product's origin, which admins can override in Product Details.

Each pack needs a selling price. Blank MRP uses that pack's selling price, and a blank SKU is generated from the product name and pack label. Opening stock starts at zero for every pack, and blank batch expiry is calculated from the harvest date and shelf life. Saving a draft still requires the core details; vendors submit for review rather than publishing directly.

---

## 2. Database Schema (PostgreSQL / Supabase)

```sql
CREATE TABLE categories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        VARCHAR(100) UNIQUE NOT NULL,
  name        VARCHAR(120) NOT NULL,
  parent_id   UUID NULL REFERENCES categories(id),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE products (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id               UUID NOT NULL REFERENCES vendors(id),
  category_id             UUID NOT NULL REFERENCES categories(id),
  slug                    VARCHAR(150) UNIQUE NOT NULL,
  title                   VARCHAR(200) NOT NULL,
  subtitle                VARCHAR(255) NULL,
  description_md          TEXT NOT NULL,
  ingredients             TEXT NOT NULL,
  shelf_life_days         INTEGER NOT NULL,
  min_shippable_days      INTEGER NOT NULL DEFAULT 15, -- Prevent shipping near-expiry food (domestic)
  min_shippable_days_intl INTEGER NOT NULL DEFAULT 75, -- Extended buffer for weekly intl batch + customs
  is_export_eligible      BOOLEAN NOT NULL DEFAULT FALSE,
  restricted_country_codes JSONB NOT NULL DEFAULT '[]'::jsonb, -- e.g. ["AU", "NZ"] biosecurity blocks
  export_hs_code          VARCHAR(20) NULL,            -- 8-digit Indian ITC-HS code for Commercial Invoice
  storage_instructions    VARCHAR(255) NULL,
  village_origin          VARCHAR(150) NOT NULL,
  state_origin            VARCHAR(100) NOT NULL,
  fssai_license_no        VARCHAR(30) NULL,
  image_urls_json         JSONB NOT NULL DEFAULT '[]'::jsonb, -- Public R2 CDN URLs
  approval_status         TEXT NOT NULL DEFAULT 'DRAFT'
                            CHECK (approval_status IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED')),
  preorder_opens_at       TIMESTAMPTZ NULL,
  estimated_dispatch_date DATE NULL,
  search_vector           TSVECTOR GENERATED ALWAYS AS (
                            to_tsvector('english',
                              coalesce(title, '') || ' ' ||
                              coalesce(subtitle, '') || ' ' ||
                              coalesce(ingredients, '') || ' ' ||
                              coalesce(village_origin, '')
                            )
                          ) STORED,
  deleted_at              TIMESTAMPTZ NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_products_search_vector ON products USING GIN (search_vector);
CREATE INDEX idx_products_vendor_active ON products(vendor_id) WHERE deleted_at IS NULL;

CREATE TABLE product_variants (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id           UUID NOT NULL REFERENCES products(id),
  sku                  VARCHAR(80) UNIQUE NOT NULL,
  label                VARCHAR(100) NOT NULL, -- '500ml Glass Jar', '100g Trial Pouch', '500ml Export Tin'
  packaging_type       TEXT NOT NULL DEFAULT 'GLASS_JAR'
                         CHECK (packaging_type IN ('GLASS_JAR', 'PET_EXPORT', 'TIN', 'POUCH', 'BOX')),
  image_url            TEXT NULL,             -- Optional variant-specific public R2 CDN URL
  is_trial_size        BOOLEAN NOT NULL DEFAULT FALSE,
  mrp_paise            INTEGER NOT NULL CHECK (mrp_paise > 0),
  sale_price_paise     INTEGER NOT NULL CHECK (sale_price_paise > 0 AND sale_price_paise <= mrp_paise),
  hsn_code             VARCHAR(20) NOT NULL,
  gst_rate_bps         SMALLINT NOT NULL CHECK (gst_rate_bps IN (0, 500, 1200, 1800, 2800)),
  price_includes_gst   BOOLEAN NOT NULL DEFAULT TRUE,
  net_weight_grams     INTEGER NOT NULL,
  gross_weight_grams   INTEGER NOT NULL,      -- Includes jar + bubble wrap
  length_cm            SMALLINT NOT NULL,
  width_cm             SMALLINT NOT NULL,
  height_cm            SMALLINT NOT NULL,
  shipping_profile_id  UUID NOT NULL REFERENCES shipping_profiles(id),
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE product_batches (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id          UUID NOT NULL REFERENCES product_variants(id),
  batch_code          VARCHAR(60) UNIQUE NOT NULL, -- Printed on QR label: e.g. FRF-TUR-2612A
  harvest_date        DATE NOT NULL,
  packed_date         DATE NULL,
  expiry_date         DATE NOT NULL,
  lab_report_url      TEXT NULL,                   -- Optional purity certificate PDF (R2)
  on_hand             INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved            INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= on_hand),
  available           INTEGER GENERATED ALWAYS AS (on_hand - reserved) STORED,
  status              TEXT NOT NULL DEFAULT 'ACTIVE'
                        CHECK (status IN ('ACTIVE', 'DEPLETED', 'EXPIRED', 'RECALLED')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_batches_fefo ON product_batches(variant_id, expiry_date ASC)
  WHERE status = 'ACTIVE';
```

---

## 3. Key Workflows & Edge Cases

- **Vendor Submission & Approval:** Vendors with `products:write` can create drafts or submit updates, which move to `PENDING_REVIEW`. Only `CATALOG_STAFF` / `SUPER_ADMIN` with `products:approve` can publish to `APPROVED`. Every price or active-status mutation must log to `audit_logs` and call `revalidateTag('product:' + productId)` immediately so ISR storefronts never serve stale prices that trigger checkout `409 CART_CHANGED` loops.
- **FEFO Allocation (First Expired, First Out):** At checkout, select active batches ordered by `expiry_date ASC` where:
  ```sql
  expiry_date > CURRENT_DATE + (required_min_shippable_days * INTERVAL '1 day')
  AND (on_hand - reserved) > 0
  ```
  Use `products.min_shippable_days` for domestic India orders and `products.min_shippable_days_intl` (60–90d) for international weekly export orders.
- **Multi-Batch Line Splitting:** If a shopper orders `qty = 4` of a variant, Batch A (earliest expiry) has `2` available, and Batch B has `10` available, FEFO allocates `2` from Batch A and `2` from Batch B, inserting **two `order_items` rows** (one per `batch_id`) so every unit's `batch_code_snapshot` and `harvest_date_snapshot` remain 100% accurate for recalls and QR traceability.

---

## 4. Dedicated Catalog & Centralized Media Library UI (Zero Modal CRUD)

All catalog, variant, category, and media workflows use full-width dedicated pages:
- **WordPress-Inspired 3-Column Product Editor (`ProductEditorWorkspace`):** Powers `/admin/products/create`, `/admin/products/[id]/edit`, `/vendor/products/create`, and `/vendor/products/[id]/edit` backed by transactional `POST /api/console/products` & `PATCH /api/console/products/[id]`:
  - **Left Sidebar (9 plain-English sections on the same route):** *General*, *Product Details*, *Photos & Videos*, *Price*, *Options & Variations* (with auto-combination builder), *Stock & Inventory*, *Delivery & Shipping* (progressive export disclosure), *Search Engine Settings* (with live Google Search preview), and *Advanced Settings* — with live completion checkmarks and full state preservation across section switches.
  - **Center Workspace:** Everyday language, `Required` / `Optional` labels, helpful examples, inline validation errors, savings % preview, drag-and-drop photo uploads + inline Media Library picker.
  - **Right Sidebar:** Sticky *Publish* panel (role-aware: Admin Publish/Update vs. Vendor Submit for Approval + Save Draft + unsaved-changes guard), *Organization* panel, and clickable 5-item *Readiness Checklist*.
- **Admin Products & Categories:** `/admin/products` (search, filters, pagination, bulk Approve/Draft/Reject/Archive), `/admin/products/[id]` (overview, live FEFO batch manager), `/admin/products/[id]/variants/create`, and `/admin/categories/*`.
- **Centralized Media Library (`/admin/media` & vendor-scoped `/vendor/media`):** Merges verified Cloudflare R2 uploads (`public.uploads`) with curated catalog WebP assets (`src/lib/media/library.ts`), supports multi-file drag-and-drop quarantine upload + magic-byte verification, alt-text SEO metadata, **Used vs. Unused Media** detection, and inline gallery picking/reordering/primary-image selection inside every Product Editor without duplicating files.
- **Vendor Product Submission (`/vendor/products`, `/create`, `/[id]/edit`):** Strictly scoped to `session.user.vendorId`; new vendor submissions always enter `PENDING_REVIEW` and appear in `/staff/approvals` and `/admin/products?status=PENDING_REVIEW`.
- **Scheduled Harvest Drops:** When `preorder_opens_at` is set (evaluated in `Asia/Kolkata` IST), PDP displays a pre-order badge and `estimated_dispatch_date` so seasonal village harvests can be booked ahead of arrival.
- **Vendor FSSAI Hard-Gate:** Storefront queries and checkout validation filter out products belonging to vendors whose `status != 'ACTIVE'` or `fssai_expires_at < CURRENT_DATE`.
- **Batch Recall:** Flipping a batch to `RECALLED` immediately removes it from checkout allocation and lets Admin query all `order_items` matching `batch_code_snapshot` to notify affected customers via WhatsApp/email.
