# Module 03: Catalog, Variants & Harvest Batch Management

## 1. Domain Model

Food products at First Rain Farms have three distinct layers:
1. **`products`** — Conceptual item (e.g., *Salem Heirloom Turmeric Powder*, *A2 Bilona Cow Ghee*), linked to a `vendor_id` and `category_id`.
2. **`product_variants`** — Purchasable SKUs (e.g., `100g Trial Pack`, `250g Glass Jar`, `500g Glass Jar`, `1kg Value Pack`) with price in paise, GST metadata, physical dimensions/weight, and shipping profile.
3. **`product_batches`** — Physical farm harvest or small-batch production runs with `batch_code`, `harvest_date`, `packed_date`, `expiry_date`, lab purity report PDF (Cloudflare R2 URL), and FEFO stock counts. For made-to-order variants, the real batch is recorded after payment and harvest; no fictitious batch or harvest date is created at listing or checkout.
4. **Made-to-order windows** — Explicitly opened capacity for a variant, with held and committed quantities. Windows do not replenish automatically.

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
- **Made-to-Order Harvest Windows:** A product variant can be listed without physical opening stock and assigned a dispatch lead time. An authorized Admin or vendor explicitly opens a window with a finite capacity; checkout atomically reserves that capacity for a pending prepaid order and commits it when payment succeeds. Pending payment expiry/failure releases the hold. A successful order snapshots its dispatch-by date and shelf life, while `batch_id`, `batch_code_snapshot`, and `harvest_date_snapshot` remain null until the vendor logs the actual harvest batch. Bundles and international shipping are not supported for these variants.
- **Harvest, cancellation, and dispatch:** The vendor records actual harvest/expiry dates and a unique batch code against the paid order. Harvest entry is vendor-scoped, audited, and creates the real batch plus inventory movements. A full refund before harvest cancels the committed capacity reservation; a harvested item keeps its traceability and does not restore capacity. Admin dispatch is rejected while any made-to-order line lacks a real batch.

---

## 4. Dedicated Catalog & Centralized Media Library UI (Zero Modal CRUD)

All catalog, variant, category, and media workflows use full-width dedicated pages:
- **WordPress-Inspired 3-Column Product Editor (`ProductEditorWorkspace`):** Powers `/admin/products/create`, `/admin/products/[id]/edit`, `/vendor/products/create`, and `/vendor/products/[id]/edit` backed by transactional `POST /api/console/products` & `PATCH /api/console/products/[id]`:
  - **Left Sidebar (9 plain-English sections on the same route):** *General*, *Product Details*, *Photos & Videos*, *Price*, *Options & Variations* (with auto-combination builder), *Stock & Inventory*, *Delivery & Shipping* (progressive export disclosure), *Search Engine Settings* (with live Google Search preview), and *Advanced Settings* — with live completion checkmarks and full state preservation across section switches.
  - **Center Workspace:** Everyday language, `Required` / `Optional` labels, helpful examples, inline validation errors, savings % preview, drag-and-drop photo uploads + inline Media Library picker.
  - **Right Sidebar:** Sticky *Publish* panel (role-aware: Admin Publish/Update vs. Vendor Submit for Approval + Save Draft + unsaved-changes guard), *Organization* panel (single required `Product Category *` selector, producer assignment, tags), and clickable 5-item *Readiness Checklist*.
  - **Made-to-Order:** Toggle the variant to order-to-harvest, set dispatch lead time and initial harvest-window capacity, then explicitly open another finite window when needed. Made-to-order variants cannot have opening physical stock or export eligibility.
- **Admin Products & Categories:** `/admin/products` (search, filters, pagination, bulk Approve/Draft/Reject/Archive gated by `products:approve`), `/admin/products/[id]` (overview, live FEFO batch manager), `/admin/products/[id]/variants/create`, and `/admin/categories/*` (taxonomy mutations gated strictly by `categories:manage`).
- **Centralized Media Library (`/admin/media` & vendor-scoped `/vendor/media`):** Merges verified Cloudflare R2 uploads (`public.uploads`) with curated catalog WebP assets (`src/lib/media/library.ts`), supports multi-file drag-and-drop quarantine upload + magic-byte verification, alt-text SEO metadata (gated by `media:manage`), **Used vs. Unused Media** detection, and inline gallery picking/reordering/primary-image selection inside every Product Editor without duplicating files.
- **Vendor Product Submission (`/vendor/products`, `/create`, `/[id]/edit`):** Strictly scoped to `session.user.vendorId`; new vendor submissions always enter `PENDING_REVIEW` and appear in `/staff/approvals` and `/admin/products?status=PENDING_REVIEW`.
- **Scheduled Harvest Drops:** When `preorder_opens_at` is set (evaluated in `Asia/Kolkata` IST), PDP displays a pre-order badge and `estimated_dispatch_date` so seasonal village harvests can be booked ahead of arrival.
- **Vendor Status & Platform FSSAI Display:** Storefront queries and checkout validation filter out products belonging to vendors whose `status != 'ACTIVE'`. FSSAI is owned at the platform level by **First Rain Farms** (`storefront_settings.key = 'platform_compliance'` via `/admin/settings`), resolved in priority order via `resolveProductFssaiLicenseNo()` in `src/lib/vendors/fssai.ts`: `product.fssai_license_no` override → First Rain Farms platform FSSAI → optional `vendor.fssai_license_no` → hidden cleanly when not yet configured. Village farmers/groups are never blocked at checkout for lacking an individual FSSAI license.
- **Batch Recall:** Flipping a batch to `RECALLED` immediately removes it from checkout allocation and lets Admin query all `order_items` matching `batch_code_snapshot` to notify affected customers via WhatsApp/email.

---

## 5. Product "From First Rain to Life" Timeline & Village Sourcing Model

- **Product-Specific Timeline (`ProductSoilTimeline`):** Rendered on `/products/[slug]` (`src/components/store/product-soil-timeline.tsx`) with zero extra DB columns or client JS overhead, tailoring 4 steps automatically to each product:
  - **Freshly picked to order (`is_made_to_order = true`):** `01 Village Farm` → `02 Picked to Order` (*"Freshly picked after you order"* — never kept in warehouse storage) → `03 Sorted & Packed` → `04 Fast Dispatch` (within `made_to_order_dispatch_days`).
  - **Small-batch pantry (`is_made_to_order = false`):** `01 Village Origin` → `02 Village Craft` → `03 Batch-Dated` (live batch code, harvest date, and direct `/batch/[batchCode]` link) → `04 Safe Delivery`.
- **Single-Origin Default (1 Product → 1 Village) & Future Multi-Village Path:**
  - **Launch default:** Keep **1 product → 1 village/vendor** (`products.vendor_id`, `products.village_origin`, `products.state_origin`). Single-origin storytelling is clearer for shoppers and keeps per-vendor `vendor_orders` and payout ledgers unambiguous.
  - **Distinct regional varieties:** When two villages produce different regional varieties or taste profiles, list them as separate single-origin products (supported today with zero schema changes).
  - **Future multi-village staple failover (1 Product → Many Villages):** When scaling a shared staple that needs automatic failover between villages across seasons, move `vendor_id` and `village_origin` down to `product_batches` and `made_to_order_windows` (batch-level origin). FEFO will then fulfill automatically from whichever village has the freshest open lot, and `ProductSoilTimeline` + `/batch/[batchCode]` can display the active batch's exact village with no UI redesign.
