# Module 14: Storefront CMS, SEO, Search & QR Batch Traceability

## 1. QR Batch Traceability (`/batch/[batchCode]`)

Every First Rain Farms jar/pouch label prints a QR code pointing to `https://firstrainfarms.com/batch/FRF-TUR-2612A`:
- Displays product name, **Village / District Origin**, **Harvest Date**, **Packed Date**, **Best Before**, **Producer / Farm Story**, **FSSAI License**, and a downloadable **Lab Purity Report PDF** (when available).
- Cached with Next.js ISR (`revalidateTag('batch:' + batchCode)`) so QR scans open instantaneously on mobile networks.

---

## 2. Storefront CMS & Typed Section Blocks

Avoid building a heavy drag-and-drop page builder. Use typed Next.js section components driven by `campaigns` and a lightweight `storefront_settings` JSONB key-value table:

```sql
CREATE TABLE storefront_settings (
  key         VARCHAR(80) PRIMARY KEY, -- e.g. 'storefront_announcement_bar', 'manual_payment_and_support'
  value_json  JSONB NOT NULL,
  updated_by  UUID NULL REFERENCES users(id),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

Active live keys managed in `/admin/settings` (gated by `settings:manage`, audited in `audit_logs`, and cached with `unstable_cache` tag `storefront-settings` + immediate revalidation on save):
- **`storefront_announcement_bar`:** Controls the slim top strip in `StoreHeader` (`enabled` toggle, `text` up to 220 chars, optional safe `link_url` starting with `/` or `https://`).
- **`manual_payment_and_support`:** Controls live UPI VPA, payee name, bank account/IFSC, WhatsApp support number, support email, and checkout instruction note shown on `/order-success/[id]` and `/contact`.

Core typed storefront sections (styled per [`docs/BRANDING.md`](../BRANDING.md)):
- **Hero Banner** (`/brand/banners/hero-banner.webp`, *"Life Grows Here, Naturally."* tagline, primary **Shop Now** CTA pointing directly to `/shop`, plus Starter Packs link).
- **Category Strip** (5 core categories, featuring `/brand/banners/category-ghee-oils-spices.webp` & `/brand/banners/category-millets-produce-pickles.webp`).
- **Featured Harvest / Best Sellers** (live stock & trial-size badges).
- **Farm-to-Jar Origin Story** (`/brand/banners/about-us-banner.webp`, producer spotlights + QR transparency callout).
- **Verified Customer Reviews & Trust Badges** (FSSAI, Small-Batch, Glass-Jar Safe Packaging).

---

## 3. Search, Discovery & Technical SEO

- **Search, Facets & Canonical `snake_case` URL Params (Supabase PostgreSQL Native):** Use the generated `products.search_vector` (`TSVECTOR`) with its `GIN` index (Module 03) plus `pg_trgm` extension for Indian spelling/typo tolerance (e.g., *ghee/ghi*, *turmeric/haldi*, *jaggery/gud*), driven by shareable **`snake_case` query parameters** (`nuqs` + Zod):
  - `/collections/[slug]` & `/search`: `search_query`, `category_slug`, `min_price`, `max_price`, `is_trial_size`, `shipping_type` (`pan_india` | `local_fresh` | `intl_export`), `packaging_type`, `in_stock_only`, `sort_by`, `page`.
  - `/products/[slug]`: `variant_sku`, `delivery_country`, `delivery_pincode`.
  - Upgrade to Meilisearch/Typesense only if SKU count exceeds ~2,000.
- **Social Commerce & Organic Reach Feeds:**
  - `GET /api/feeds/meta-catalog.xml` & `GET /api/feeds/google-merchant.xml` — ISR/CDN-cached XML feeds of all `APPROVED`, in-stock variants from active FSSAI-valid producers for Instagram Shop, WhatsApp Catalog, Google Shopping, and Meta Advantage+ ads.
  - **R2-Hosted Farm Story Videos:** Serve compressed 15–30s vertical farm videos from Cloudflare R2 (`cdn.firstrainfarms.com/stories/*.mp4`) instead of heavy Instagram iframes to protect Core Web Vitals (LCP).
  - **Deep-Link Pre-Filled Carts:** Support `/cart?add_sku=...&qty=...&coupon_code=...` for 1-tap Instagram Bio, Reel, and WhatsApp broadcast links.
  - **Attribution & Server-Side CAPI:** Capture `utm_source`, `utm_medium`, `utm_campaign`, `creator_code` in first-party cookie `frf_attr` (30d), freeze onto `orders.attribution_json`, and fire deduplicated Meta CAPI / Google Enhanced Conversions from Inngest (SHA-256 hashed PII, DPDP-consent gated).
- **Technical SEO:**
  - **Canonical Filter Hygiene:** Emit `<link rel="canonical">` pointing to the clean base URL on filtered/sorted collection pages (and `noindex, follow` on multi-facet filter combinations) so Googlebot does not waste crawl budget on query-param permutations.
  - Dynamic `sitemap.xml` covering all `APPROVED` products (from active, FSSAI-valid vendors), active categories, seasonal campaigns, and public batch pages.
  - `robots.txt` disallowing `/admin`, `/vendor`, `/account`, `/cart`, `/checkout`, and `/api`.
  - JSON-LD structured data (`Organization`, `Product`, `Offer`, `AggregateRating`, `BreadcrumbList`) on every PDP.
  - Social & OpenGraph images: default `/og-social-preview.jpg` (1200×630) + dynamic per-product OpenGraph images (`next/og`) styled in `#F4EEE1` / `#1E3F32` / `#A65A38` / `#6E8473` / `#C98A4B` with `Libre Baskerville` & `DM Sans`.

---

## 4. Mandatory India KYC & Food Compliance Pages

Required before Razorpay activates live payments and for FSSAI compliance:
- **Terms & Conditions** (`/policies/terms`)
- **Privacy Policy** (`/policies/privacy` — aligned with India DPDP Act)
- **Shipping & Delivery Policy** (`/policies/shipping` — shelf-stable vs. local fresh rules & perishable cutoffs)
- **Refund, Cancellation & Glass-Jar Breakage Policy** (`/policies/refunds` — clear 48-hour photo-claim replacement/refund rules & prepaid policy)
- **Contact & Footer:** Physical Indian business address, support email, WhatsApp support number, and **FSSAI Registration/License Number** visible in the site footer and on every PDP.
