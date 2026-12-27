# First Rain Farms — Platform Architecture & Engineering Documentation

**Domain:** `https://firstrainfarms.com`  
**Tagline:** *Life Grows Here, Naturally.*  
**Stack:** Next.js 16 (App Router, Turbopack, TypeScript) · Vercel (`bom1` Mumbai) · Supabase PostgreSQL 17 (`ap-south-1` Mumbai) + Drizzle ORM · Better Auth 1.7 (PostgreSQL DB Sessions + Google OAuth + Phone OTP) · Upstash Redis (Rate Limiting & Secondary Storage) · Cloudflare (DNS, WAF, Turnstile, R2) · Razorpay (with automatic Day-1 Manual UPI / Bank Transfer fallback) · Shiprocket (with Day-1 Manual Courier Dispatch) · Resend · WhatsApp Business API · Inngest

---

## Internal User Guides (Start Here)

- **[Staff & Operations User Guide](docs/STAFF_OPERATIONS_GUIDE.md)** — Plain-English handbook for founders & staff: glossary (Batch Codes, UTR, FEFO, Made-to-Order, Seasonal Windows), daily UPI verification & dispatch playbook, inventory/batch handling, roles, and troubleshooting.
- **[Developer & AI Reference Guide](docs/DEVELOPER_GUIDE.md)** — Fast codebase map, local commands, end-to-end file pointers, common engineering checklists, and index to all 17 deep-dive module specs.
- **[Zero-to-Live Product & Store Onboarding Guide](docs/PRODUCT_ONBOARDING_GUIDE.md)** — Step-by-step setup starting from a completely empty production database.
- **[Brand Guidelines](docs/BRANDING.md)** — Colors, typography, asset paths, and village-storytelling claim guardrails.

---

## Brand Identity Quick Reference

Full brand guidelines, CSS tokens, typography, and asset paths live in [`docs/BRANDING.md`](docs/BRANDING.md) (web-optimized WebP assets in `public/`).

| Token | Value | Usage |
| :--- | :--- | :--- |
| **Warm Ivory Canvas** | `#FAF8F3` | Storefront & console page canvas |
| **Textured Cream** | `#F4EEE1` | Warm paper sections, badges, footer/label surfaces |
| **Deep Forest Green** | `#1E3F32` | Primary text, headings, buttons, dark footer/brand accents |
| **Terracotta Brown** | `#A65A38` | Subheadings, dividers, harvest/sale badges, active console sidebar accents, hover states |
| **Muted Sage Green** | `#4F735B` / `#6E8473` | Botanical accents, verified badges, delivery highlights |
| **Golden Ochre** | `#C98A4B` | Warm highlights, dark-mode accents |
| **Console Sidebar Surface** | `#FFFFFF` (`border-stone-200`) | Clean white Vercel/Stripe-style sidebar with warm cream (`#F4EEE1`) active pills, official horizontal/circular brand logos, and terracotta accents |
| **Typography** | `Libre Baskerville` · `DM Sans` · `Lora` | Headings · Body/UI · Accent/Editorial callouts |
| **Header Logo** | `/brand/logos/logo-horizontal-light.webp` (40–60 px) | Left-aligned in navbar (dark variant for dark footers) |
| **Hero & Footer Logo** | `/brand/logos/logo-primary-stacked.webp` | Hero section & compact footer mark |
| **Favicon / Social** | `/favicon.ico`, `/og-social-preview.jpg`, `/brand/logos/logo-circular-icon.webp` | Browser tab, PWA, OG link previews, social avatars |

### Core Product Categories
1. Pure Ghee & Cold-Pressed Oils
2. Spices & Masalas
3. Traditional Pickles & Homemade Foods
4. Grains & Millets
5. Fresh Produce *(local scheduled delivery only)*

---

## Local Setup & Day-1 Operations Quickstart

### 1. Install, Migrate & Seed
```bash
npm ci
npm run db:migrate     # Applies registered Drizzle migrations (0000–0009)
npm run db:seed        # Optional: seeds sample categories, shipping profiles, products & batches
npm run dev            # Runs Next.js 16 Turbopack dev server on http://localhost:3000
```

> **Starting from a completely empty production database (no sample data, no vendors, no categories)?** Follow the step-by-step **[Zero-to-Live Product & Store Onboarding Guide](docs/PRODUCT_ONBOARDING_GUIDE.md)** for the exact dependency order, shipping SQL prerequisites, product data sheet, and go-live checklist.

### 2. Bootstrap Your Founder Super-Admin Account
```bash
npm run admin:bootstrap -- your-google-email@gmail.com
```
Then sign in with **Continue with Google** at `/login` (Google OAuth requires `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` with callback URIs `http://localhost:3000/api/auth/callback/google` and `https://firstrainfarms.com/api/auth/callback/google`). Better Auth persists sessions directly in Supabase `public.sessions` (`storeSessionInDatabase: true`) alongside Upstash Redis rate limiting.

### 3. Day-1 Manual UPI / Bank Transfer & Manual Shipping Mode
First Rain Farms is built so you can accept and fulfill real prepaid orders on Day 1 **before** setting up Razorpay or Shiprocket accounts — with zero throwaway code:

- **Manual UPI / Bank Transfer Checkout:** Whenever `RAZORPAY_KEY_SECRET` is unset, `/checkout` automatically holds FEFO harvest batch stock for **24 hours**, redirects to `/order-success/[id]`, shows your live UPI ID (with 1-tap Copy & Android `upi://pay` deep link) and Bank Account/IFSC details from `/admin/settings`, lets the customer submit their **12-digit UTR / bank reference** (`POST /api/orders/[id]/manual-payment`), and provides a 1-tap WhatsApp screenshot link. Adding `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` later automatically switches checkout to Razorpay with zero code changes.
- **Three-Console Operations Platform (`ConsoleShell` — Crisp White Full-Width Collapsible Left Sidebar with Brand Logos + Sticky Breadcrumbs, Zero Modal CRUD):**
  - **Admin Console (`/admin`):** Platform Overview (`/admin`), Catalog & Products (`/admin/products`, `/create`, `/[id]`, `/[id]/edit` using the WordPress-inspired 3-column Product Editor, `/[id]/variants/create`), Categories (`/admin/categories`, `/create`, `/[id]/edit`), Centralized Media Library (`/admin/media`), Sales & Orders (`/admin/orders`, `/[id]`), Returns & Claims (`/admin/returns`, `/[id]`), Payments & Invoices (`/admin/payments`), Vendors & Payouts (`/admin/vendors`, `/create`, `/[id]`), Customers (`/admin/customers`, `/[id]`), Inventory & FEFO Batches (`/admin/inventory`), Marketing & Reviews (`/admin/marketing`, `/create`), BI Reports & CSV Exports (`/admin/reports`, `GET /api/admin/reports/export`), Staff & 21-Permission Matrix (`/admin/staff`, `/invite`, `/[id]`), Audit Logs (`/admin/audit`), and Store Settings (`/admin/settings` — live Storefront Announcement Bar + UPI/Bank/WhatsApp details).
  - **Vendor Console (`/vendor` — Strictly `vendor_id`-Scoped):** Dashboard (`/vendor`), My Products (`/vendor/products`, `/create`, `/[id]/edit` with 3-column Product Editor), Media Library (`/vendor/media`), My Orders (`/vendor/orders`, `/[id]`), Earnings & Statements (`/vendor/payouts`), and Farm Profile (`/vendor/profile`).
  - **Internal Staff Console (`/staff` — Permission-Filtered Queues):** Operations Desk (`/staff`), Catalog Moderation (`/staff/approvals`), Order Fulfillment (`/staff/fulfillment`), and Support & Claims (`/staff/support`).

### 4. Verification Commands
```bash
npm run typecheck      # tsc --noEmit
npm run lint           # ESLint 10 flat config
npm test               # Vitest unit & security regression suite (76 tests across 14 suites)
npm run db:check       # Drizzle migration & snapshot integrity check (13 migrations: 0000–0012)
npm run build          # Production Next.js build
```

---

## Architecture Principles (Non-Negotiable Invariants)

1. **Modular Monolith:** One Next.js App Router codebase with isolated Route Groups: `/(store)`, `/(vendor)`, `/(admin)`, and `/api`.
2. **Integer Money Everywhere:** Store all monetary amounts as integer **paise** (`INTEGER` / `BIGINT`) and tax/commission rates as **basis points** (`bps`, e.g., `500` = 5%). Never use floating-point math.
3. **Decoupled State Machines:** Every `orders` and `vendor_orders` row tracks `payment_status`, `fulfillment_status`, and `return_claim_status` independently.
4. **Immutable Order Snapshots:** Freeze product title, variant, SKU, unit price, proportional coupon discount, HSN code, GST rate + CGST/SGST/IGST split, batch code, and harvest date on `order_items` at checkout (expanding bundles and multi-batch FEFO splits into component lines).
5. **Append-Only Ledgers:** Inventory (`inventory_movements`), vendor payables (`vendor_ledger_entries`), and customer store credit (`customer_wallet_entries`) are append-only ledgers enforced by PostgreSQL `BEFORE UPDATE OR DELETE` immutability triggers—never mutate balances directly. Keep all internal accounting in **INR paise**, storing foreign presentment currency separately on export orders.
6. **Phone-First Customer Auth + Code-Defined Permissions:** Better Auth with PostgreSQL database sessions (`storeSessionInDatabase: true`) supports Phone OTP (WhatsApp-first + SMS fallback), Google OAuth (with trusted account linking), and future social logins for customers, while keeping verified Google OAuth mandatory for staff and vendors. `PERMISSIONS` and `ROLE_TEMPLATES` live in TypeScript (`as const`); runtime access is stored in `permission_user` (`VARCHAR(80)`), separate from `vendor_id` row scoping.
7. **Idempotency & Webhooks as Source of Truth:** Checkout requires an `idempotency_key`. Razorpay and Shiprocket webhooks are verified via HMAC and deduplicated atomically inside the business transaction via `webhook_events`. Never trust browser redirects or client UTR submissions to mark orders paid.
8. **Soft Deletes, Platform FSSAI & Audit Trail:** Never hard-delete users, vendors, products, batches, or orders. First Rain Farms holds the platform-level FSSAI license in `/admin/settings` (`storefront_settings.platform_compliance`, with optional per-product overrides) — village farmers do not need individual FSSAI licenses and are never gated at checkout by vendor FSSAI fields. Log all privileged mutations in `audit_logs`.

---

## Implementation Status Matrix (17 Modules)

| # | Module | Status | Notes |
| :---: | :--- | :---: | :--- |
| 01 | Architecture & Infra | **Done** | Next.js 16.5.3 App Router (Turbopack), Vercel `bom1`, Supabase PG17 `ap-south-1`, Upstash Redis, `env.ts` fail-fast, PG17 `age` backup workflow, hardened CI (`audit --audit-level=high`, `db:check`, ESLint 9) |
| 02 | Auth, RBAC & Permissions | **Done** | Better Auth 1.7 DB sessions (`storeSessionInDatabase: true`, `input: false` on privileged fields, trusted Google account linking), `+91` Phone OTP (Turnstile UI + blocked direct send bypass + fail-closed Redis limits), Google OAuth, **21 granular permissions across 5 domains**, 10 role templates, `/admin/staff/[id]` granular `permission_user` matrix & session revocation, `admin:bootstrap` CLI |
| 03 | Catalog & Batches | **Done** | Filmbase-style `/shop` search & collapsible filter sidebar, platform-owned FSSAI resolution (no vendor FSSAI gating), FEFO-shippable stock filtering, made-to-order harvest windows, SQL `tsvector` + `pg_trgm` search, WordPress-inspired 3-column Product Editor (`/admin/products/*`, `/vendor/products/*`) backed by transactional `/api/console/products` APIs, dedicated Category CRUD (`/admin/categories/*`), bulk approval actions, and Centralized Media Library (`/admin/media`, `/vendor/media`) |
| 04 | Inventory & Reservations | **Done** | Atomic FEFO multi-batch splits, conditional SQL holds (15-min Razorpay / 24h Manual UPI), Inngest expiry + wallet reversal, dedicated `/admin/inventory` FEFO aging console, append-only `inventory_movements` trigger |
| 05 | Cart, Checkout & Payments | **Done** | Server-side `/api/cart` (signed rotating `HttpOnly` cookie, DB upsells, stock caps), `/checkout`, automatic Day-1 Manual UPI/Bank Transfer mode (UTR submission + admin verification with PostgreSQL-unique `MANUAL:<UTR>`), outside-tx Razorpay orders, atomic `webhook_events` + all-or-nothing late-payment stock & wallet recovery, `/order-success/[id]`, `/admin/payments` |
| 06 | Orders, Fulfillment & Claims | **Done** | Decoupled states, dedicated `/admin/orders` + `/admin/orders/[id]` workspace (Confirm Paid, Cancel Unpaid, Ship Manually, Mark Delivered, Printable GST Invoices, 1-click WhatsApp updates, Audit Timeline), `/admin/returns` + `/admin/returns/[id]` claims resolution with wallet credit, public `/track`, 3-phase recoverable refunds + Credit Notes, chargeback `DISPUTE_HOLD` |
| 07 | Shipping & Logistics | **Done (Manual + Webhook)** | Live `/api/shipping/pincode`, `/api/shipping/quote`, PIN/local-fresh & export weight-cap enforced inside checkout tx, Manual Courier Dispatch (`provider = 'MANUAL'` into `shipments` + `shipment_events`), atomic Shiprocket webhook (automated Shiprocket booking API ready for Phase 2 keys) |
| 08 | Vendors & Payout Ledger | **Done** | Sole Seller of Record (`PRINCIPAL_INVENTORY`), dedicated `/admin/vendors/*` onboarding/profile/commission/FSSAI management, append-only `vendor_ledger_entries` trigger, `v_vendor_balances`, 48h domestic & `HUB_QC_PASSED` export Inngest settlement, `FOR UPDATE`-locked UTR payout settlement, and full `vendor_id`-scoped `/vendor/*` console |
| 09 | Promotions, Bundles & Seasonal | **Done** | Bundle expansion at checkout, row-locked promotion scope (`ALL`/`CATEGORY`/`PRODUCT`/`VENDOR`) & per-user/global limits, `/admin/marketing` + `/create` coupon manager & review moderation, `/seasonal` & `/gifting` pages |
| 10 | Dashboards & Portals | **Done** | Crisp white brand-logo collapsible left-sidebar `ConsoleShell` powering all three distinct role consoles: **Admin Console (`/admin/*`)**, **Vendor Console (`/vendor/*`)**, and **Internal Staff Operations Console (`/staff/*`)**, plus `/account` hub |
| 11 | Reporting, GST & Analytics | **Done** | 2-digit Indian GST state codes, odd-paisa CGST/SGST split, zero-rated LUT export math, gapless `fiscal_counters`, printable statutory GST / LUT Export Invoice (`/api/admin/orders/[id]/invoice`), `/admin/reports` BI dashboard (Gross/Net, AOV, GST HSN Table 12, vendor performance) + RFC-4180 CSV exports (`GET /api/admin/reports/export`) |
| 12 | Notifications | **Done** | Meta WhatsApp Cloud API + MSG91 OTP fallback, 1-click Admin WhatsApp customer links, Resend guarded by `isDeliverableEmail()`, `notification_logs`, explicit outbox dispatcher |
| 13 | Wallet, Reviews & Loyalty | **Done** | Append-only `customer_wallet_entries` (`SUM` across all rows), FIFO expiry Inngest cron, `/account` wallet hub, `PENDING`-moderated reviews |
| 14 | CMS, SEO & Traceability | **Done** | Mobile-first storefront (homepage Shop Now CTA → `/shop`), sleek single-row navigation, DB-managed live Storefront Announcement Bar (`/admin/settings` → `storefront_announcement_bar`), `/shop`, `/track`, dynamic `/contact` wired to `/admin/settings`, 5-language switcher, safe-serialized JSON-LD, Merchant/Meta XML feeds (503 on outage, plain text + MRP/sale price), `noindex` `/batch/[batchCode]` |
| 15 | Jobs, Observability & Security | **Done** | Unified `/api/inngest` crons + `domain_outbox_events`, R2 quarantine presign + `/api/uploads/verify` magic-byte verification & moderation promotion, default-deny RLS + `REVOKE ALL` from `anon`/`authenticated`, auth-first guarded mutations |
| 16 | DB Schema & API Contracts | **Done** | PostgreSQL schema (incl. `uploads`, `domain_outbox_events`, `storefront_settings`, `made_to_order_windows`, `made_to_order_reservations`), 10 registered Drizzle migrations (`0000`–`0009`) verified with `db:check` and synced in `drizzle.__drizzle_migrations` |
| 17 | International Weekly Shipping | **Done** | `/global-shipping`, `/api/shipping/export-batch/next`, corridor weight-slab quotes & max-weight enforcement, weekly cutoff Inngest lock, `BATCHED_FOR_EXPORT` & `HUB_QC_PASSED` settlement |

---

## Complete Module Directory (17 Modules)

### Core Platform & Commerce
- [`docs/modules/01-architecture-and-infrastructure.md`](docs/modules/01-architecture-and-infrastructure.md) — Modular monolith layout, Vercel `bom1` / Supabase `ap-south-1` / Cloudflare R2 topology, Supavisor pooling, Inngest Crons, nightly encrypted `pg_dump` → R2 backups, caching/ISR.
- [`docs/modules/02-auth-rbac-and-permissions.md`](docs/modules/02-auth-rbac-and-permissions.md) — Better Auth DB sessions, Phone OTP (WhatsApp-first + SMS fallback + synthetic-email guard), Google OAuth + future social logins, Turnstile anti-abuse, invite-only elevation, `PERMISSIONS` & `ROLE_TEMPLATES`, `permission_user`, FK-constrained row scoping.
- [`docs/modules/03-catalog-and-batch-management.md`](docs/modules/03-catalog-and-batch-management.md) — Categories, variants (with variant images & export packaging types), HSN/GST config, harvest batches, FEFO rules (including multi-batch line splits), scheduled harvest drops, vendor approval workflow.
- [`docs/modules/04-inventory-and-reservations.md`](docs/modules/04-inventory-and-reservations.md) — Three-bucket inventory (`on_hand`, `reserved`, generated `available`), `inventory_movements` ledger, atomic checkout reservation, TTL release + wallet reversal.
- [`docs/modules/05-cart-checkout-and-payments.md`](docs/modules/05-cart-checkout-and-payments.md) — Server-side `carts`, prepaid-only policy, Day-1 Manual UPI/Bank mode, 100%-wallet orders, outside-tx Razorpay creation with lazy retry/compensation, webhook amount/currency checks & chargeback disputes, late-payment recovery, proportional discount allocation, nightly reconciliation.
- [`docs/modules/06-orders-fulfillment-and-claims.md`](docs/modules/06-orders-fulfillment-and-claims.md) — Decoupled order state machines, idempotent `refunds` table & wallet/Razorpay refund waterfall, `claims` & `invoices_and_credit_notes` schemas, immutable GST Credit Notes, breakage/leakage claims with photo proof, replacements.
- [`docs/modules/07-shipping-and-logistics.md`](docs/modules/07-shipping-and-logistics.md) — Hybrid fulfillment (`VENDOR_DIRECT`, `HUB_CONSOLIDATED`, `LOCAL_DELIVERY`), PIN serviceability, volumetric weight & courier weight-discrepancy tracking, perishable weekend cutoffs, Manual Dispatch + Shiprocket/Delhivery integration, NDR & RTO workflows.
- [`docs/modules/08-vendors-and-payout-ledger.md`](docs/modules/08-vendors-and-payout-ledger.md) — First Rain Farms as sole Seller of Record (`PRINCIPAL_INVENTORY` default) for verified village producers, FSSAI schema & auto-expiry gate, idempotent double-entry `vendor_ledger_entries`, `FOR UPDATE` payout locks, 48h domestic & `HUB_QC_PASSED` export settlement triggers, UTR payout batches & Phase 3 Razorpay Route.
- [`docs/modules/09-promotions-bundles-and-seasonal.md`](docs/modules/09-promotions-bundles-and-seasonal.md) — Seasonal `campaigns`, non-stackable `promotions` with atomic `promotion_redemptions`, platform vs. vendor funding, virtual `bundles` expanded into component `order_items`, gifting mode.
- [`docs/modules/10-dashboards-and-portals.md`](docs/modules/10-dashboards-and-portals.md) — Left-sidebar Admin/Ops Console, Vendor Portal, and Customer Account screen maps & action queues.
- [`docs/modules/11-reporting-gst-and-analytics.md`](docs/modules/11-reporting-gst-and-analytics.md) — Daily pulse, GST/HSN/CGST/SGST/IGST packs (including odd-paisa & shipping GST rules), vendor SLA, FEFO ageing, shipping margin, retention cohorts, CSV exports.

### Operational, Growth & Compliance Modules
- [`docs/modules/12-notifications-and-communications.md`](docs/modules/12-notifications-and-communications.md) — Resend email + WhatsApp Business API lifecycle templates (with email-less phone-only customer fallback), OTP templates, reorder nudges, waitlist alerts, `notification_logs`.
- [`docs/modules/13-customer-wallet-reviews-and-loyalty.md`](docs/modules/13-customer-wallet-reviews-and-loyalty.md) — First Rain Wallet (store credit ledger + automatic expiry reversal), saved `customer_addresses`, verified-purchase photo reviews, `product_waitlists`, Phase 3 subscriptions.
- [`docs/modules/14-cms-storefront-seo-and-traceability.md`](docs/modules/14-cms-storefront-seo-and-traceability.md) — Typed storefront sections (`storefront_settings`), QR Batch Traceability (`/batch/[batchCode]`), PostgreSQL `tsvector`/`GIN` search & facets, SEO/JSON-LD, India KYC & FSSAI policy pages.
- [`docs/modules/15-background-jobs-observability-and-security.md`](docs/modules/15-background-jobs-observability-and-security.md) — Async jobs (Inngest), structured logging, public vs. private R2 buckets, Turnstile & Upstash Redis rate limiting, Supabase storage hygiene, DPDP Act compliance, `audit_logs`.
- [`docs/modules/16-database-schema-and-api-contracts.md`](docs/modules/16-database-schema-and-api-contracts.md) — Master PostgreSQL table directory (45 tables), API Route & Server Action index, webhook contracts, `.env.example`.
- [`docs/modules/17-international-weekly-shipping.md`](docs/modules/17-international-weekly-shipping.md) — Weekly consolidated international export batches, country food restrictions & `min_shippable_days_intl`, zero-rated LUT export GST, Razorpay International multi-currency, DDU/DDP duties, no-RTO & `HUB_QC_PASSED` farmer settlement.

---

## AI Agent Skills Included

This repository includes ready-to-use instructions and modular skills for AI coding assistants (Antigravity, Cursor, Claude Code, Gemini CLI, Codex):

- [`AGENTS.md`](AGENTS.md) — Master agent rules and architectural guardrails.
- [`Add product`](.agents/skills/add-product/SKILL.md) — Browser-driven product onboarding: match or design a category, resolve or onboard the vendor, and enter the listing safely.
- [`.agents/skills/first-rain-architecture/SKILL.md`](.agents/skills/first-rain-architecture/SKILL.md)
- [`.agents/skills/mobile-first-storefront/SKILL.md`](.agents/skills/mobile-first-storefront/SKILL.md)
- [`.agents/skills/rbac-and-security/SKILL.md`](.agents/skills/rbac-and-security/SKILL.md)
- [`.agents/skills/permission-review-on-change/SKILL.md`](.agents/skills/permission-review-on-change/SKILL.md)
- [`.agents/skills/checkout-and-payments/SKILL.md`](.agents/skills/checkout-and-payments/SKILL.md)
- [`.agents/skills/shipping-and-fulfillment/SKILL.md`](.agents/skills/shipping-and-fulfillment/SKILL.md)
- [`.agents/skills/vendor-ledger-and-gst/SKILL.md`](.agents/skills/vendor-ledger-and-gst/SKILL.md)
- [`.agents/skills/promotions-and-seasonal/SKILL.md`](.agents/skills/promotions-and-seasonal/SKILL.md)
- [`.agents/skills/testing-and-edge-cases/SKILL.md`](.agents/skills/testing-and-edge-cases/SKILL.md)

---

## Phased Rollout Plan

| Phase | Scope | Goal |
| :--- | :--- | :--- |
| **Phase 1: Day-1 Launch (Live)** | Mobile-first storefront (`/shop`, PDP, `/track`, `/contact`, `/batch/[code]`), Better Auth DB sessions (Google OAuth + Phone OTP), `permission_user` RBAC, Prepaid checkout (automatic Day-1 Manual UPI/Bank mode + Razorpay-ready), Left-sidebar Admin Console (Orders, Manual Courier Dispatch, Printable GST Invoices, Catalog & Harvest Batch Stock Manager, Payment Settings, Staff & Audit Logs), mandatory India KYC/FSSAI pages. | Accept and fulfill real orders immediately on clean ledger & snapshot foundations with zero throwaway code. |
| **Phase 2: Gateway & Courier Automation** | Enable Razorpay + Shiprocket credentials, Vendor Portal self-serve fulfillment, weekly consolidated international export batches (ShiprocketX, LUT `0%` GST export invoices, Razorpay International DDU), automated WhatsApp Business lifecycle notifications, monthly GSTR-1 CSV packs, customer self-serve breakage claims UI. | Automate payment capture, courier booking, and NRI diaspora export workflows. |
| **Phase 3: Scale & Retention** | Additional social logins (Instagram, Facebook, Apple), DDP pre-paid international duties & *"Add to Pending Weekly Box"*, Razorpay Route split settlements, Monthly Ghee & Oil Box subscriptions, automated consumption-cycle WhatsApp reorder nudges, advanced cohort analytics. | Maximize LTV and automate multi-vendor & cross-border treasury. |
