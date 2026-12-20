# First Rain Farms — Platform Architecture & Engineering Documentation

**Domain:** `FirstRainFarms.com`  
**Tagline:** *Life Grows Here, Naturally.*  
**Stack:** Next.js (App Router, TypeScript) · Vercel Pro (`bom1` Mumbai) · Supabase PostgreSQL (`ap-south-1` Mumbai) + Drizzle ORM · Better Auth (Phone OTP + Google + Social Logins) · Cloudflare (DNS, WAF, Turnstile, R2) · Upstash Redis · Razorpay · Shiprocket · Resend · WhatsApp Business API

---

## Brand Identity Quick Reference

Full brand guidelines, CSS tokens, typography, and asset paths live in [`docs/BRANDING.md`](docs/BRANDING.md) (web-optimized assets in `public/`).

| Token | Value | Usage |
| :--- | :--- | :--- |
| **Textured Cream** | `#F4EEE1` | Primary page background (organic, paper-like feel) |
| **Deep Forest Green** | `#1E3F32` | Primary text, headers, CTAs, Razorpay modal, footer |
| **Terracotta Brown** | `#A65A38` | Subheadings, dividers, harvest/sale badges, hover states |
| **Muted Sage Green** | `#6E8473` | Botanical accents, foliage, subtle UI highlights |
| **Golden Ochre** | `#C98A4B` | Warm highlights, dark-mode logo accents, grain/oil motifs |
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

## Architecture Principles (Non-Negotiable Invariants)

1. **Modular Monolith:** One Next.js App Router codebase with isolated Route Groups: `/(store)`, `/(vendor)`, `/(admin)`, and `/api`.
2. **Integer Money Everywhere:** Store all monetary amounts as integer **paise** (`INTEGER` / `BIGINT`) and tax/commission rates as **basis points** (`bps`, e.g., `500` = 5%). Never use floating-point math.
3. **Decoupled State Machines:** Every `orders` and `vendor_orders` row tracks `payment_status`, `fulfillment_status`, and `return_claim_status` independently.
4. **Immutable Order Snapshots:** Freeze product title, variant, SKU, unit price, proportional coupon discount, HSN code, GST rate + CGST/SGST/IGST split, batch code, and harvest date on `order_items` at checkout (expanding bundles and multi-batch FEFO splits into component lines).
5. **Append-Only Ledgers:** Inventory (`inventory_movements`), vendor payables (`vendor_ledger_entries`), and customer store credit (`customer_wallet_entries`) are append-only ledgers—never mutate balances directly. Keep all internal accounting in **INR paise**, storing foreign presentment currency separately on export orders.
6. **Phone-First Customer Auth + Code-Defined Permissions:** Better Auth with PostgreSQL database sessions supports Phone OTP (WhatsApp-first + SMS fallback), Google OAuth, and future social logins (Instagram/Facebook/Apple) for customers, while keeping Google OAuth mandatory for staff and vendors. `PERMISSIONS` and `ROLE_TEMPLATES` live in TypeScript (`as const`); runtime access is stored in `permission_user` (`VARCHAR(80)`), separate from `vendor_id` row scoping.
7. **Idempotency & Webhooks as Source of Truth:** Checkout requires an `idempotency_key`. Razorpay and Shiprocket webhooks are verified via HMAC and deduplicated via `webhook_events`. Never trust browser redirects to mark orders paid.
8. **Soft Deletes, FSSAI Gating & Audit Trail:** Never hard-delete users, vendors, products, batches, or orders. Automatically gate vendors with expired FSSAI certificates from new sales, and log all privileged mutations in `audit_logs`.

---

## Implementation Status Matrix (17 Modules)

| # | Module | Status | Notes |
| :---: | :--- | :---: | :--- |
| 01 | Architecture & Infra | **Done** | Next.js 15 App Router, Vercel `bom1`, Supabase `ap-south-1`, `env.ts` fail-fast, PG17 `age` backup workflow, hardened CI |
| 02 | Auth, RBAC & Permissions | **Done** | Better Auth DB sessions (`input: false` on privileged fields), `+91` Phone OTP (WhatsApp/MSG91 + Turnstile + Upstash 4-layer rate limit), Google OAuth, 8h staff cap, step-up auth, invite-only elevation |
| 03 | Catalog & Batches | **Done** | IST FSSAI gating, FEFO-shippable stock filtering, SQL `tsvector` + `pg_trgm` search, PLP/PDP/Collections, Admin approval action |
| 04 | Inventory & Reservations | **Done** | Atomic FEFO multi-batch splits, conditional SQL holds, 15-min Inngest expiry + wallet reversal, append-only `inventory_movements` trigger |
| 05 | Cart, Checkout & Payments | **Done** | Server-side `/api/cart` (signed rotating `HttpOnly` cookie, DB upsells, stock caps), `/checkout`, outside-tx Razorpay orders, HMAC webhooks, late-payment recovery, `/order-success/[id]` |
| 06 | Orders, Fulfillment & Claims | **Done** | Decoupled states, `refunds` waterfall + Credit Notes, `claims` schema, chargeback `DISPUTE_HOLD` |
| 07 | Shipping & Logistics | **Done** | Live `/api/shipping/pincode`, `/api/shipping/quote` (volumetric weight), Shiprocket webhook (48h settlement eligibility, no RTO food restock) |
| 08 | Vendors & Payout Ledger | **Done** | Sole Seller of Record (`PRINCIPAL_INVENTORY`), append-only `vendor_ledger_entries` trigger, `v_vendor_balances`, 48h domestic & `HUB_QC_PASSED` export Inngest settlement |
| 09 | Promotions, Bundles & Seasonal | **Done** | Bundle expansion at checkout, atomic coupon usage limits, `/seasonal` & `/gifting` pages, stackable redemptions |
| 10 | Dashboards & Portals | **Done** | Permission-gated `/admin/*` (Command Center, Orders, Catalog Approvals, Vendors, Staff Invites, Audit Logs) & `vendor_id`-scoped mobile `/vendor` Pack Queue |
| 11 | Reporting, GST & Analytics | **Done** | 2-digit Indian GST state codes, odd-paisa CGST/SGST split, zero-rated LUT export math, gapless `fiscal_counters` + statutory HTML invoice generator |
| 12 | Notifications | **Done** | Meta WhatsApp Cloud API + MSG91 OTP fallback, Resend guarded by `isDeliverableEmail()`, `notification_logs`, outbox dispatcher |
| 13 | Wallet, Reviews & Loyalty | **Done** | Append-only `customer_wallet_entries` (`SUM` across all rows), FIFO expiry Inngest cron, `/account` wallet hub, `PENDING`-moderated reviews |
| 14 | CMS, SEO & Traceability | **Done** | Branded mobile-first storefront, 5-language switcher, safe-serialized JSON-LD, Merchant/Meta XML feeds (503 on outage, plain text + MRP/sale price), `noindex` `/batch/[batchCode]` |
| 15 | Jobs, Observability & Security | **Done** | Unified `/api/inngest` crons + `domain_outbox_events`, R2 quarantine uploads + magic-byte verification, default-deny RLS + `REVOKE ALL` from `anon`/`authenticated` |
| 16 | DB Schema & API Contracts | **Done** | 45 PostgreSQL tables (incl. `uploads` & `domain_outbox_events`), 3 SQL migrations applied live to Supabase |
| 17 | International Weekly Shipping | **Done** | `/global-shipping`, `/api/shipping/export-batch/next`, corridor weight-slab quotes, weekly cutoff Inngest lock, `BATCHED_FOR_EXPORT` & `HUB_QC_PASSED` settlement |

---

## Complete Module Directory (17 Modules)

### Core Platform & Commerce
- [`docs/modules/01-architecture-and-infrastructure.md`](docs/modules/01-architecture-and-infrastructure.md) — Modular monolith layout, Vercel `bom1` / Supabase `ap-south-1` / Cloudflare R2 topology, Supavisor pooling, Inngest Crons, nightly encrypted `pg_dump` → R2 backups, caching/ISR.
- [`docs/modules/02-auth-rbac-and-permissions.md`](docs/modules/02-auth-rbac-and-permissions.md) — Better Auth DB sessions, Phone OTP (WhatsApp-first + SMS fallback + synthetic-email guard), Google OAuth + future social logins, Turnstile anti-abuse, invite-only elevation, `PERMISSIONS` & `ROLE_TEMPLATES`, `permission_user`, FK-constrained row scoping.
- [`docs/modules/03-catalog-and-batch-management.md`](docs/modules/03-catalog-and-batch-management.md) — Categories, variants (with variant images & export packaging types), HSN/GST config, harvest batches, FEFO rules (including multi-batch line splits), scheduled harvest drops, vendor approval workflow.
- [`docs/modules/04-inventory-and-reservations.md`](docs/modules/04-inventory-and-reservations.md) — Three-bucket inventory (`on_hand`, `reserved`, generated `available`), `inventory_movements` ledger, atomic checkout reservation, 15-min TTL release + wallet reversal.
- [`docs/modules/05-cart-checkout-and-payments.md`](docs/modules/05-cart-checkout-and-payments.md) — Server-side `carts`, prepaid-only policy, 100%-wallet orders, outside-tx Razorpay creation with lazy retry/compensation, webhook amount/currency checks & chargeback disputes, late-payment recovery, proportional discount allocation, nightly reconciliation.
- [`docs/modules/06-orders-fulfillment-and-claims.md`](docs/modules/06-orders-fulfillment-and-claims.md) — Decoupled order state machines, idempotent `refunds` table & wallet/Razorpay refund waterfall, `claims` & `invoices_and_credit_notes` schemas, immutable GST Credit Notes, breakage/leakage claims with photo proof, replacements.
- [`docs/modules/07-shipping-and-logistics.md`](docs/modules/07-shipping-and-logistics.md) — Hybrid fulfillment (`VENDOR_DIRECT`, `HUB_CONSOLIDATED`, `LOCAL_DELIVERY`), PIN serviceability, volumetric weight & courier weight-discrepancy tracking, perishable weekend cutoffs, Shiprocket/Delhivery integration, NDR & RTO workflows.
- [`docs/modules/08-vendors-and-payout-ledger.md`](docs/modules/08-vendors-and-payout-ledger.md) — First Rain Farms as sole Seller of Record (`PRINCIPAL_INVENTORY` default) for verified village producers, FSSAI schema & auto-expiry gate, idempotent double-entry `vendor_ledger_entries`, `FOR UPDATE` payout locks, 48h domestic & `HUB_QC_PASSED` export settlement triggers, UTR payout batches & Phase 3 Razorpay Route.
- [`docs/modules/09-promotions-bundles-and-seasonal.md`](docs/modules/09-promotions-bundles-and-seasonal.md) — Seasonal `campaigns`, non-stackable `promotions` with atomic `promotion_redemptions`, platform vs. vendor funding, virtual `bundles` expanded into component `order_items`, gifting mode.
- [`docs/modules/10-dashboards-and-portals.md`](docs/modules/10-dashboards-and-portals.md) — Exception-driven Admin/Ops Console, Vendor Portal, and Customer Account screen maps & action queues.
- [`docs/modules/11-reporting-gst-and-analytics.md`](docs/modules/11-reporting-gst-and-analytics.md) — Daily pulse, GST/HSN/CGST/SGST/IGST packs (including odd-paisa & shipping GST rules), vendor SLA, FEFO ageing, shipping margin, retention cohorts, CSV exports.

### Operational, Growth & Compliance Modules
- [`docs/modules/12-notifications-and-communications.md`](docs/modules/12-notifications-and-communications.md) — Resend email + WhatsApp Business API lifecycle templates (with email-less phone-only customer fallback), OTP templates, reorder nudges, waitlist alerts, `notification_logs`.
- [`docs/modules/13-customer-wallet-reviews-and-loyalty.md`](docs/modules/13-customer-wallet-reviews-and-loyalty.md) — First Rain Wallet (store credit ledger + automatic expiry reversal), saved `customer_addresses`, verified-purchase photo reviews, `product_waitlists`, Phase 3 subscriptions.
- [`docs/modules/14-cms-storefront-seo-and-traceability.md`](docs/modules/14-cms-storefront-seo-and-traceability.md) — Typed storefront sections (`storefront_settings`), QR Batch Traceability (`/batch/[batchCode]`), PostgreSQL `tsvector`/`GIN` search & facets, SEO/JSON-LD, India KYC & FSSAI policy pages.
- [`docs/modules/15-background-jobs-observability-and-security.md`](docs/modules/15-background-jobs-observability-and-security.md) — Async jobs (Inngest/QStash/Vercel Cron), Sentry, structured logging, public vs. private R2 buckets, Turnstile & rate limiting, Supabase 500 MB storage hygiene, DPDP Act compliance, `audit_logs`.
- [`docs/modules/16-database-schema-and-api-contracts.md`](docs/modules/16-database-schema-and-api-contracts.md) — Master PostgreSQL table directory (43 tables), API Route & Server Action index, webhook contracts, `.env.example`.
- [`docs/modules/17-international-weekly-shipping.md`](docs/modules/17-international-weekly-shipping.md) — Weekly consolidated international export batches, country food restrictions & `min_shippable_days_intl`, zero-rated LUT export GST, Razorpay International multi-currency, DDU/DDP duties, no-RTO & `HUB_QC_PASSED` farmer settlement.

---

## AI Agent Skills Included

This repository includes ready-to-use instructions and modular skills for AI coding assistants (Antigravity, Cursor, Claude Code, Gemini CLI, Codex):

- [`AGENTS.md`](AGENTS.md) — Master agent rules and architectural guardrails.
- [`.agents/skills/first-rain-architecture/SKILL.md`](.agents/skills/first-rain-architecture/SKILL.md)
- [`.agents/skills/mobile-first-storefront/SKILL.md`](.agents/skills/mobile-first-storefront/SKILL.md)
- [`.agents/skills/rbac-and-security/SKILL.md`](.agents/skills/rbac-and-security/SKILL.md)
- [`.agents/skills/checkout-and-payments/SKILL.md`](.agents/skills/checkout-and-payments/SKILL.md)
- [`.agents/skills/shipping-and-fulfillment/SKILL.md`](.agents/skills/shipping-and-fulfillment/SKILL.md)
- [`.agents/skills/vendor-ledger-and-gst/SKILL.md`](.agents/skills/vendor-ledger-and-gst/SKILL.md)
- [`.agents/skills/promotions-and-seasonal/SKILL.md`](.agents/skills/promotions-and-seasonal/SKILL.md)
- [`.agents/skills/testing-and-edge-cases/SKILL.md`](.agents/skills/testing-and-edge-cases/SKILL.md)

---

## Phased Rollout Plan

| Phase | Scope | Goal |
| :--- | :--- | :--- |
| **Phase 1: Launch MVP** | Storefront, Better Auth (Phone OTP via WhatsApp + Google OAuth), `permission_user` RBAC, Prepaid-only Razorpay checkout with atomic FEFO reservations & idempotent webhooks, Admin Orders/Catalog/Vendors/Staff console, manual Shiprocket labels, weekly UTR vendor payouts, mandatory India KYC/FSSAI pages. | Accept real orders safely on clean ledger & snapshot foundations within Supabase free tier + R2. |
| **Phase 2: Ops Automation** | Vendor Portal self-serve fulfillment, automated Shiprocket API booking & tracking webhooks, weekly consolidated international export batches (ShiprocketX, LUT `0%` GST export invoices, Razorpay International DDU), WhatsApp Business lifecycle notifications + SMS OTP fallback, PDF GST invoices & Credit Notes, FEFO expiry & FSSAI auto-gating alerts, QR batch traceability pages, Wallet store credit. | Eliminate manual ops bottlenecks, unlock NRI diaspora exports, & cut breakage/NDR overhead. |
| **Phase 3: Scale & Retention** | Additional social logins (Instagram, Facebook, Apple), DDP pre-paid international duties & *"Add to Pending Weekly Box"*, Razorpay Route split settlements, Monthly Ghee & Oil Box subscriptions, automated consumption-cycle WhatsApp reorder nudges, advanced cohort analytics, optional partial-COD for vetted repeat buyers. | Maximize LTV and automate multi-vendor & cross-border treasury. |
