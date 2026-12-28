# AGENTS.md — First Rain Farms Engineering Rules

You are working on **First Rain Farms (`FirstRainFarms.com`)**, a multi-vendor Indian D2C food e-commerce platform built as a Next.js App Router modular monolith on **Vercel (`bom1` Mumbai)**, **Supabase PostgreSQL (`ap-south-1` Mumbai)** with **Drizzle ORM**, **Better Auth**, and **Cloudflare R2**.

> **Brand North Star (Read on Every Change):**
> *Don't make First Rain Farms look like just another online grocery store. Its differentiation should be the connection between village farmers, traditional food knowledge, authentic ingredients, and thoughtfully sourced products. Your catalog, product pages, photography, and packaging should consistently communicate that story.*

## Mandatory Architectural Invariants (NEVER Violate)

1. **Money & Math:** Always store and calculate currency in integer **paise** (`INTEGER`/`BIGINT`) and percentages in **basis points** (`bps`, `500` = 5%). Never use floats for money, tax, or commissions. For intra-state GST splits (`CGST` + `SGST`), use integer division with remainder (`cgst = Math.floor(gst / 2)`, `sgst = gst - cgst`).
2. **Auth, Permissions & Scoping:**
   - Use **Better Auth** with **database-backed sessions** in Supabase PostgreSQL (`sessions` table)—never JWT-only sessions.
   - Support **Phone OTP (WhatsApp-first + SMS fallback)** and **Google OAuth** for `CUSTOMER` accounts (plus future Instagram/Facebook/Apple social logins). Guard Resend email sends with `isDeliverableEmail()` (`email_is_synthetic = FALSE`) so Better Auth phone-only placeholder emails never bounce. Keep **Google OAuth (verified email) mandatory** for all Staff and Vendor accounts—never allow Phone OTP elevation to privileged roles.
   - Protect OTP send endpoints with **Cloudflare Turnstile** and Redis sliding-window rate limits to prevent OTP pumping.
   - All permission keys live in `src/lib/auth/permissions.ts` (`PERMISSIONS` `as const`) and are persisted in `permission_user` (`VARCHAR(80)`). Never create `user_roles`, `roles`, or PostgreSQL `ENUM` permission columns.
   - **Mandatory Permission Review on Every Change:** Whenever creating new functionality or modifying existing routes, actions, or UI controls, load `.agents/skills/permission-review-on-change/SKILL.md` to verify least-privilege scopes, avoid overloading unrelated permissions, update `ROLE_TEMPLATES`/tests/docs, and sync live `super_admin` grants via `npm run admin:bootstrap`.
   - Always check `requirePermission(...)` (or `requireAnyPermission(...)`) inside every Server Action, Server Component, and Route Handler—never rely on `middleware.ts` alone.
   - Always enforce `vendor_id` row scoping (`requireVendorScope`) for vendor users (with FK-constrained `users.vendor_id` → `vendors.id`) so one producer can never read or mutate another producer's data.
3. **Database, Backups, Jobs & Storage Hygiene:**
   - Use Supabase's **Supavisor Transaction Pooler** (`DATABASE_URL`, port `6543`) via **`pg` (`node-postgres`) + `drizzle-orm/node-postgres`** (unnamed single-roundtrip queries, zero extended-query pipelining deadlocks, and safe `db.transaction()` support) for serverless runtime and `DIRECT_URL` (port `5432`) for Drizzle migrations and nightly backups only.
   - Run all scheduled sweeps as **Inngest Cron Functions** (with batching `LIMIT 50`, retries, and zero DB writes on no-op ticks)—not duplicated in `vercel.json`.
   - Run a **nightly encrypted `pg_dump` → private Cloudflare R2** backup job (with monthly restore verification) to protect financial ledgers and statutory GST invoices.
   - Store all binary assets (product photos, KYC/FSSAI docs, claim photos, PDF invoices) in **Cloudflare R2** (public vs. private buckets via presigned URLs)—never in PostgreSQL.
4. **Seller of Record, Order States & Snapshots:**
   - **First Rain Farms is the sole Seller of Record (`PRINCIPAL_INVENTORY` default):** Verified village producers supply under the First Rain Farms brand (preserving farm origin & QR traceability) while First Rain issues one unified GST or LUT Export Invoice (`fiscal_counters` gap-free numbering).
   - Never collapse orders into one `status` column. Maintain independent `payment_status`, `fulfillment_status`, and `return_claim_status` on both `orders` and `vendor_orders`.
   - Never join historical receipts or GST invoices back to live `products` prices. Always read/write immutable snapshots on `order_items` (including expanded bundle components and multi-batch FEFO splits).
5. **Atomic Inventory & Append-Only Ledgers:**
   - Never do read-then-write stock decrements. Use conditional atomic SQL updates (`WHERE (on_hand - reserved) >= $1`) inside a PostgreSQL transaction and log `inventory_movements`.
   - Never mutate vendor or customer wallet balances directly; append rows to `vendor_ledger_entries` (enforcing `uq_vendor_ledger_settlement` and locking `vendors.id FOR UPDATE` before payouts) or `customer_wallet_entries` (balance = `SUM(amount_paise)` across **all** rows—never filter out expired credits dynamically; use FIFO `EXPIRY` debit entries).
   - Always reverse held `wallet_used_paise` (`ORDER_REVERSAL`) whenever an unpaid order expires or fails.
   - Never auto-restock RTO food packages.
6. **Payments, Refunds, Disputes & Webhooks:**
   - Never trust browser redirects or client-sent cart totals. Recalculate everything from PostgreSQL, enforce `idempotency_key`, verify HMAC signatures + exact `amount`/`currency` on webhooks, and deduplicate via `webhook_events`.
   - **Never hold a PostgreSQL transaction open across Razorpay HTTP calls:** commit the short `PENDING` order tx first, call Razorpay outside the tx, compensate immediately on hard failure, and lazily backfill `razorpay_order_id` on idempotent retry.
   - Handle late Razorpay `payment.captured` webhooks arriving after the 15-min reservation expiry by attempting atomic stock re-reservation—or flagging/auto-refunding if stock is gone.
   - Track every refund in `refunds` (`idempotency_key` + `razorpay_refund_id`) using a deterministic **Refund Waterfall** (captured Razorpay balance first, wallet remainder second). Handle `payment.dispute.*` webhooks by immediately freezing unsettled vendor payouts (`DISPUTE_HOLD`).
   - Launch **Prepaid-Only** (UPI/Cards/Netbanking/Wallet) to avoid high glass-jar COD RTO losses.
7. **International Weekly Export Shipping:**
   - Route all international orders (`destination_country_code != 'IN'`) through `HUB_CONSOLIDATED` and attach them to an `OPEN` weekly `export_dispatch_batches` record (`fulfillment_status = 'BATCHED_FOR_EXPORT'` until weekly cutoff locks).
   - Enforce `products.is_export_eligible`, `restricted_country_codes`, and `min_shippable_days_intl` (60–90d) at cart/checkout.
   - Treat exports as **Zero-Rated (`0%` GST under LUT)** with `EXPORT_INVOICE` + Commercial Invoice PDF; keep all ledgers in integer **INR paise** while snapshotting `presentment_currency`/`presentment_total_minor`/`fx_rate_snapshot`.
   - Never RTO international parcels (abandon on unresolvable NDR) and never air-reship standalone broken jars (refund/wallet/next-order credit); settle village vendors on `HUB_QC_PASSED` for export orders.
8. **URL State, Storage Boundaries & Zustand:**
   - **Public, shareable UI & filter state** (catalog/search filters, variant selection, admin/vendor queue filters, public API query params) MUST live in **`snake_case` URL query parameters** (`nuqs` + Zod in `src/lib/url/`), with canonical SEO tags on filtered collection pages.
   - **Security & identity tokens** (`better-auth.session_token`, `frf_guest_cart`, `frf_guest_order`, CSRF/OAuth state) MUST live strictly in **`HttpOnly; Secure; SameSite=Lax` cookies**—NEVER in `localStorage`, `sessionStorage`, Zustand, or URL query params.
   - **Non-sensitive preferences** (`destination_country_code`, `delivery_pincode`, `presentment_currency`, dismissed banners) may persist in `localStorage` via selective **Zustand** `persist`. Use lean Zustand stores (`src/stores/`) only for cross-component client chrome (`useCartDrawerStore`, `useDeliveryContextStore`, in-memory-only `useCheckoutStore`)—never duplicate Server Component data or URL filter state in Zustand.
9. **Brand Identity & Storytelling (`docs/BRANDING.md`):**
   - **Never make First Rain Farms look like a generic online grocery store.** Every catalog page, product detail page, photo, copy block, and packaging label must highlight the connection between **village farmers**, **traditional food knowledge**, **authentic ingredients**, and **thoughtfully sourced products** (grounded in the three brand pillars: *Traditional Foods*, *Farm Harvest*, *Nature's Goodness*). Never make unsubstantiated claims (*organic*, *A2*, *medicinal*, *chemical-free*, *export-certified*) without verified proof.
   - Tagline: *"Life Grows Here, Naturally."* · Colors: Cream `#F4EEE1`, Forest `#1E3F32`, Terracotta `#A65A38`, Sage `#6E8473`, Ochre `#C98A4B` · Fonts: `Libre Baskerville` (headings), `DM Sans` (body), `Lora` (accents). Use web-optimized logos/banners from `public/brand/` and icons from `public/`. Keep console sidebars clean crisp white (`bg-white`) with terracotta/cream accents (avoid heavy dark-green walls).
10. **Audit, Compliance & Soft Deletes:** Never hard-delete core entities. Log all privileged admin/finance/permission mutations to `audit_logs`. First Rain Farms holds the platform-level FSSAI license in `/admin/settings` (`storefront_settings` key `platform_compliance`, with optional per-product overrides in `products.fssai_license_no`); village farmers/groups do not require individual FSSAI licenses and are never gated at checkout by vendor FSSAI fields.

## Internal Guides & Canonical Docs

- **`docs/STAFF_OPERATIONS_GUIDE.md`** — Plain-English operations handbook & glossary for founders and staff (daily UPI checks, batch codes, fulfillment, roles).
- **`docs/DEVELOPER_GUIDE.md`** — Fast codebase map, local setup, end-to-end file pointers, and index to `docs/modules/01–17`.
- **`docs/PRODUCT_ONBOARDING_GUIDE.md`** — Empty-database zero-to-live onboarding runbook.
- **`docs/BRANDING.md`** — Brand tokens, asset paths, and copy claim guardrails.

## Modular Skills Index

Before implementing a feature or onboarding a product, load the relevant skill in `.agents/skills/`:
- `first-rain-architecture` — Next.js App Router layout, Supabase Postgres/Drizzle pooling, Cloudflare R2 uploads, ISR caching, brand UI
- `add-product` — Browser-driven Admin Console workflow to add a product (name, category design/creation, vendor resolution/onboarding, seasonal windows, price & GST, SKU, opening batch, photos & timeline) with brand-claim guardrails
- `product-image-generator` — Full 4–5 photo natural village photography sets per product (1 Main Hero + 4 Timeline Stages for "From First Rain to Life"), mandatory official First Rain Farms logo watermark via `sharp`, `<150 KB` 4:3 WebP optimization, descriptive R2 filenames (`<slug>-hero-1` / `<slug>-timeline-1..4`), 3-wide wave batching, and 429 quota/tracker rules
- `mobile-first-storefront` — 360–412px Android-first storefront & Vendor Portal UX, 44px touch targets, sticky mobile buy bars, 4G LCP/WebP budgets, WhatsApp-first mobile patterns
- `rbac-and-security` — Better Auth DB sessions, Phone OTP + Google + future social logins, `permission_user`, invites, row scoping, audit logs
- `permission-review-on-change` — **Mandatory on every feature/update:** review & update `PERMISSIONS`, `ROLE_TEMPLATES`, route/action/UI guards, tests, docs & live super-admin grants whenever adding or modifying functionality
- `checkout-and-payments` — Cart validation, FEFO atomic reservations, Razorpay orders & webhooks, late-payment recovery, wallet holds, refunds
- `shipping-and-fulfillment` — Hybrid fulfillment, PIN checks, volumetric weight, Shiprocket, NDR/RTO, perishable cutoffs, weekly international export batches
- `vendor-ledger-and-gst` — Double-entry vendor payouts, `HUB_QC_PASSED` export settlements, GST HSN/CGST/SGST/IGST, zero-rated LUT export invoices, TCS/TDS hooks, invoices & credit notes
- `promotions-and-seasonal` — Campaigns, non-stackable coupons, atomic coupon limits, expanded bundles, QR batch pages
- `testing-and-edge-cases` — Race conditions, late webhooks, partial refunds, expired batches, platform FSSAI resolution, RBAC isolation

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
