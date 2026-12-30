# First Rain Farms — Developer & AI Reference Guide

> **Audience:** Engineers and AI coding assistants working on `FirstRainFarms`.  
> **In-app web viewer:** All docs in `docs/` are rendered live in the Admin Panel at `/admin/guide` (`src/app/(admin)/admin/guide/page.tsx`).  
> **For staff & non-technical operations**, see [`docs/STAFF_OPERATIONS_GUIDE.md`](STAFF_OPERATIONS_GUIDE.md).  
> **For non-negotiable engineering rules**, always follow [`AGENTS.md`](../AGENTS.md) and the modular skills in [`.agents/skills/`](../.agents/skills/).  
> **For deep subsystem specifications**, see [`docs/modules/`](modules/) (17 modules — do not duplicate specs here).

---

## 1. Architecture & Stack Snapshot

- **Framework:** Next.js 16.5 (App Router, Turbopack, React 19, TypeScript strict + `noUncheckedIndexedAccess`)
- **Hosting:** Vercel (`bom1` Mumbai)
- **Database:** Supabase PostgreSQL 17 (`ap-south-1` Mumbai) via **Drizzle ORM** + `node-postgres` (`pg`)
  - `DATABASE_URL` → Supavisor Transaction Pooler (port `6543`) for runtime queries
  - `DIRECT_URL` → Direct Postgres connection (port `5432`) for `drizzle-kit` migrations and nightly `pg_dump` backups
- **Auth:** Better Auth 1.7 with database-backed sessions (`public.sessions`), `+91` Phone OTP + Google OAuth (mandatory for staff/vendors), Cloudflare Turnstile, Upstash Redis sliding-window rate limiting
- **Storage:** Cloudflare R2 (private quarantine bucket → magic-byte verified → public CDN bucket)
- **Payments:** Prepaid-only — Razorpay (with automatic Day-1 Manual UPI / Bank Transfer fallback when `RAZORPAY_KEY_SECRET` is unset)
- **Background Jobs:** Inngest crons & event handlers (`/api/inngest`)
- **State Boundaries:** Shareable filter/UI state in `snake_case` URL params (`nuqs` + Zod in `src/lib/url/`); auth/guest cookies strictly `HttpOnly; Secure; SameSite=Lax`; lightweight client UI chrome in `src/stores/` (Zustand).

---

## 2. Local Setup & Verification Commands

```bash
# 1. Install dependencies
npm ci

# 2. Load .env.local and apply Drizzle migrations (0000–0012)
set -a; . ./.env.local; set +a
npm run db:migrate

# 3. Optional: seed sample data OR bootstrap a super_admin on an empty DB
npm run db:seed
npm run admin:bootstrap -- your-google-email@gmail.com

# 4. Run dev server (http://localhost:3000)
npm run dev
```

### Standard Verification Suite (Run Before Every Push)
```bash
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint 10 flat config
npm test            # Vitest suite (14 files, 76 tests)
npm run db:check    # Drizzle migration & snapshot integrity (13 migrations: 0000–0012)
npm run build       # Production Next.js build
```

> **Empty production DB bootstrap?** Follow [`docs/PRODUCT_ONBOARDING_GUIDE.md`](PRODUCT_ONBOARDING_GUIDE.md) for the exact table dependency order.

---

## 3. Repository & Codebase Map

```text
FirstRainFarms/
├── AGENTS.md                         # Mandatory engineering invariants & brand north star
├── .agents/skills/                   # Domain playbooks (rbac, checkout, shipping, gst, add-product, etc.)
├── drizzle/                          # Registered SQL migrations (0000–0012) + meta journal
├── docs/
│   ├── STAFF_OPERATIONS_GUIDE.md     # Plain-English founder & staff handbook
│   ├── DEVELOPER_GUIDE.md            # This file (fast code & workflow map)
│   ├── PRODUCT_ONBOARDING_GUIDE.md   # Zero-to-live empty-DB onboarding runbook
│   ├── BRANDING.md                   # Visual tokens, copy guardrails, asset paths
│   └── modules/01..17-*.md           # Authoritative deep-dive specs per domain
├── public/brand/                     # WebP logos & brand assets
├── scripts/
│   └── bootstrap-admin.ts            # CLI to seed/sync super_admin permissions
└── src/
    ├── app/
    │   ├── (store)/                  # Customer storefront (/shop, /products/[slug], /checkout, /batch/[batchCode], /track, /account, ...)
    │   ├── (admin)/admin/            # Admin Console (/admin/*)
    │   ├── (staff)/staff/            # Staff Operations Console (/staff/*)
    │   ├── (vendor)/vendor/          # Vendor-scoped Portal (/vendor/*)
    │   └── api/                      # REST & webhook route handlers
    ├── components/
    │   ├── admin/                    # Admin interactive workspaces (e.g. AdminOrderActions, DynamicUpiQrGenerator)
    │   ├── console/                  # Shared ConsoleShell, ConsolePrimitives (StatusBadge, MetricCard, PaginationBar)
    │   ├── catalog/                  # Storefront cards, filters, PDP components
    │   └── ...
    ├── stores/                       # Lean Zustand client chrome stores
    └── lib/
        ├── auth/                     # Better Auth config, PERMISSIONS (21 keys), ROLE_TEMPLATES, guards.ts
        ├── catalog/                  # Catalog queries, seasonal window rules, search
        ├── checkout/                 # Cart, FEFO atomic reservation, made-to-order rules
        ├── console/                  # Sidebar navigation builders (1:1 parity with page guards)
        ├── db/                       # Drizzle pg pool (index.ts), schema, seed
        ├── inngest/                  # Scheduled crons (expiry, settlement, wallet FIFO, export cutoffs)
        ├── invoices/                 # Statutory GST & LUT Export Invoice + Credit Note PDFs
        ├── ledger/                   # FEFO logic, vendor double-entry ledger, wallet ledger
        ├── media/                    # R2 upload/quarantine promotion helpers
        ├── notifications/            # WhatsApp, SMS OTP, Resend (with isDeliverableEmail guard)
        ├── security/                 # Turnstile verification, Upstash Redis rate limiting, step-up auth
        ├── server/                   # executeGuardedMutation & audit logging helpers
        ├── settings/                 # storefront_settings (announcement bar, UPI/bank, platform FSSAI)
        ├── shipping/                 # PIN serviceability, radius/dispatch mode, domestic & export quotes
        ├── storage/                  # Cloudflare R2 S3 client & presigned URLs
        ├── tax/                      # Integer paise GST math (CGST/SGST odd-paisa split, IGST, LUT 0%)
        ├── time/                     # IST (Asia/Kolkata) date & Indian fiscal year helpers
        ├── url/                      # nuqs + Zod snake_case query param schemas
        └── vendors/                  # Vendor helpers & platform FSSAI resolution
```

---

## 4. Core End-to-End Workflows (File Pointers)

### A. Auth, 21 Permissions & Scoping
- **Single source of truth:** [`src/lib/auth/permissions.ts`](../src/lib/auth/permissions.ts) (`PERMISSIONS` `as const`, `PERMISSION_GROUPS`, `ROLE_TEMPLATES`, `VENDOR_ALLOWED_PERMISSIONS`).
- **Server guards:** [`src/lib/auth/guards.ts`](../src/lib/auth/guards.ts)
  - Platform staff/admin pages & APIs → `requirePermission(...)` / `requireAnyPermission(...)` (rejects any user with `vendor_id`).
  - Vendor pages & APIs → `requireVendorScope(...)` / `requireAnyVendorScope(...)` + `WHERE vendor_id = session.user.vendorId`.
- **Sidebar parity:** [`src/lib/console/navigation.ts`](../src/lib/console/navigation.ts) (`buildAdminNavGroups`, `buildStaffNavGroups`, `buildVendorNavGroups`).
- **Step-up sensitive mutations:** [`src/lib/server/action-wrapper.ts`](../src/lib/server/action-wrapper.ts) (`orders:refund`, `payouts:execute`, `users:manage`).
- **Tests:** [`src/lib/auth/auth-security.test.ts`](../src/lib/auth/auth-security.test.ts), [`src/lib/auth/guards.test.ts`](../src/lib/auth/guards.test.ts).

### B. Checkout & Payments (Manual UPI vs. Razorpay)
- **Order creation:** `POST /api/checkout/create-order` ([route.ts](../src/app/api/checkout/create-order/route.ts))
  - Recalculates prices/GST/shipping from PostgreSQL (never trusts client totals), enforces `idempotency_key`, atomically reserves FEFO batches or MTO capacity inside a short transaction, commits `PENDING`, then calls Razorpay *outside* the DB transaction.
- **Day-1 Manual UPI 1-Tap Flow:**
  - Customer taps **I Have Paid** (or **Reset to Pay** while pending) via `POST /api/orders/[id]/manual-payment` → stores `manual_payment_marked_paid` + `manual_payment_marked_paid_at` (and deduped `manual_payment_notified_at`) in `orders.attributionJson` (never marks `PAID`).
  - Admin sees highlighted amber alerts on `/admin`, `/admin/orders`, and `/admin/orders/[id]` ([AdminOrderActions.tsx](../src/components/admin/AdminOrderActions.tsx)) and confirms via `POST /api/admin/orders/confirm-payment` (`payments:verify`).
- **Razorpay webhooks:** `POST /api/webhooks/razorpay` — verifies HMAC + exact amount/currency, deduplicates via `webhook_events`, recovers late `payment.captured` after expiry, handles `payment.dispute.*` (`DISPUTE_HOLD`).

### C. Fulfillment, Harvest Batches & Invoices
- **Made-to-Order harvest stamping:** `POST /api/admin/orders/mto-harvest` and helper [`src/lib/checkout/made-to-order-rules.ts`](../src/lib/checkout/made-to-order-rules.ts) (`suggestHarvestBatchCode`).
- **Dispatch (Local Rider or Courier AWB):** `POST /api/admin/orders/dispatch` → writes `shipments` + `shipment_events`; `POST /api/admin/orders/deliver` marks delivered.
- **Shiprocket webhook:** `POST /api/webhooks/shiprocket`.
- **Statutory PDF Invoices:** `GET /api/admin/orders/[id]/invoice` (uses `fiscal_counters` gap-free numbering and immutable `order_items` snapshots).
- **Public QR Batch Traceability:** [`src/app/(store)/batch/[batchCode]/page.tsx`](../src/app/%28store%29/batch/%5BbatchCode%5D/page.tsx) (ISR 3600s, `noindex`).

### D. Media Uploads (Cloudflare R2)
- Presign into quarantine: `POST /api/uploads/presign`
- Verify magic bytes & optionally promote to public bucket: `POST /api/uploads/verify`

---

## 5. Common Development Checklists

### Adding or Modifying Any Protected Page, Action, or Button
1. Read [`.agents/skills/permission-review-on-change/SKILL.md`](../.agents/skills/permission-review-on-change/SKILL.md) first (mandatory per `AGENTS.md`).
2. Check least privilege — never overload an unrelated permission key (e.g., never put payment verification under `orders:fulfill`).
3. Enforce auth **before** Zod validation (`401`/`403`, never `400`).
4. Pass explicit capability booleans (`canVerifyPayment`, `canFulfill`, `canRefund`, etc.) from Server Components to Client Components.
5. If `PERMISSIONS` changed: update `PERMISSION_GROUPS`, `ROLE_TEMPLATES`, `auth-security.test.ts`, `guards.test.ts`, docs (`02`, `10`, `16`), and run `npm run admin:bootstrap -- <founder-email>`.

### Making a Database Schema Change
1. Load Supabase Postgres best practices and edit the Drizzle schema under `src/lib/db/`.
2. Generate a registered migration (`npm run db:generate`), inspect the SQL under `drizzle/`, and verify with `npm run db:check`.
3. Never use `db:push` in production; apply via `npm run db:migrate` using `DIRECT_URL`.
4. Respect immutability triggers (`inventory_movements`, `vendor_ledger_entries`, `customer_wallet_entries`), integer paise / `bps` columns, and default-deny RLS policies.

### Non-Negotiable Invariants (Quick Reminder)
- **Money & percentages:** Integer paise (`INTEGER`/`BIGINT`) and basis points (`bps`) only — zero floats.
- **Order states:** Keep `payment_status`, `fulfillment_status`, and `return_claim_status` decoupled.
- **Inventory:** Atomic conditional SQL `WHERE (on_hand - reserved) >= $1` — never read-then-write.
- **Ledgers:** Append-only only; reverse `wallet_used_paise` on unpaid expiry/failure; never auto-restock RTO food.
- **Emails:** Guard Resend calls with `isDeliverableEmail()` so synthetic phone-only emails never bounce.
- **Soft deletes & audit logs:** Never hard-delete core entities; log privileged mutations to `audit_logs`.

---

## 6. Deep-Dive Module Index (`docs/modules/`)

| # | Spec | Scope |
| :-: | :--- | :--- |
| 01 | [Architecture & Infra](modules/01-architecture-and-infrastructure.md) | App Router layout, Supavisor pooling, R2, backups, ISR |
| 02 | [Auth, RBAC & Permissions](modules/02-auth-rbac-and-permissions.md) | Better Auth DB sessions, OTP/OAuth, 21 permissions, vendor scoping |
| 03 | [Catalog & Batches](modules/03-catalog-and-batch-management.md) | Products, variants, HSN/GST, batches, FEFO, approvals |
| 04 | [Inventory & Reservations](modules/04-inventory-and-reservations.md) | `on_hand`/`reserved`/`available`, atomic holds, expiry cron |
| 05 | [Cart, Checkout & Payments](modules/05-cart-checkout-and-payments.md) | Cart, Manual UPI, Razorpay, webhooks, late-payment recovery |
| 06 | [Orders, Fulfillment & Claims](modules/06-orders-fulfillment-and-claims.md) | State machines, refunds waterfall, claims, Credit Notes |
| 07 | [Shipping & Logistics](modules/07-shipping-and-logistics.md) | Local rider / courier / Shiprocket, PINs, volumetric weight, NDR/RTO |
| 08 | [Vendors & Payout Ledger](modules/08-vendors-and-payout-ledger.md) | Sole Seller of Record, double-entry ledger, 48h & `HUB_QC_PASSED` settlements |
| 09 | [Promotions, Bundles & Seasonal](modules/09-promotions-bundles-and-seasonal.md) | Coupons, bundles, gifting, seasonal drops |
| 10 | [Dashboards & Portals](modules/10-dashboards-and-portals.md) | Admin, Staff & Vendor console routes and permissions |
| 11 | [Reporting, GST & Analytics](modules/11-reporting-gst-and-analytics.md) | GST math, fiscal counters, invoices, BI & CSV exports |
| 12 | [Notifications](modules/12-notifications-and-communications.md) | WhatsApp Cloud API, MSG91, Resend outbox |
| 13 | [Wallet, Reviews & Loyalty](modules/13-customer-wallet-reviews-and-loyalty.md) | Append-only wallet ledger, FIFO expiry, moderated reviews |
| 14 | [CMS, Storefront, SEO & Traceability](modules/14-cms-storefront-seo-and-traceability.md) | Storefront, announcement bar, feeds, `/batch/[batchCode]` |
| 15 | [Background Jobs & Security](modules/15-background-jobs-observability-and-security.md) | Inngest crons, R2 quarantine, RLS, rate limits |
| 16 | [DB Schema & API Contracts](modules/16-database-schema-and-api-contracts.md) | Tables, constraints, and API auth contracts |
| 17 | [International Weekly Shipping](modules/17-international-weekly-shipping.md) | Weekly export batches, LUT 0% GST, corridor slabs |
