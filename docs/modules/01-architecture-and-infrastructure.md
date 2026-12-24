# Module 01: Architecture & Infrastructure

## 1. System Topology

First Rain Farms is built as a **modular monolith** in a single Next.js (App Router, TypeScript) repository. This avoids microservices overhead while keeping Customer, Vendor, and Admin experiences cleanly isolated.

| Layer | Technology | Configuration & Rationale |
| :--- | :--- | :--- |
| **Application & API** | Next.js (App Router) on **Vercel Pro** | Commercial use requires Vercel Pro. Pin serverless functions to **`bom1` (Mumbai)** in `vercel.json` for low Indian checkout/webhook latency. |
| **DNS, CDN, WAF & Bot Guard** | **Cloudflare** (DNS, WAF, Turnstile) | Proxied DNS for `FirstRainFarms.com`, bot/DDoS protection, Cloudflare Turnstile on OTP/checkout forms, rate limiting, and CDN caching. |
| **Primary Database** | **Supabase PostgreSQL (`ap-south-1` Mumbai)** + **Drizzle ORM** | Co-located in Mumbai alongside Vercel `bom1`. Full ACID transactions, native `BIGINT` ledger aggregations, `tsvector` full-text search, and built-in **Supavisor** connection pooling. Starts free (500 MB DB); upgrade to Pro (\$25/mo, 8 GB always-on) before hitting production limits. |
| **Authentication** | **Better Auth** (PostgreSQL DB sessions) | Self-hosted in Next.js backed by Supabase Postgres (`users`, `sessions`, `accounts`, `verifications`). Supports Phone OTP (WhatsApp/SMS) + Google OAuth at launch, and Instagram/Facebook/Apple + 2FA later with zero vendor lock-in. |
| **Cache / Rate Limit** | **Upstash Redis** (Mumbai / Singapore) | Cache Shiprocket PIN serviceability quotes (6–24h), enforce sliding-window OTP/checkout/auth rate limits, and store short-lived idempotency/throttle counters. |
| **Object Storage** | **Cloudflare R2** | Zero egress fees. Two buckets: **Public bucket** (`firstrain-public`, product photos, banners, village stories via `cdn.firstrainfarms.com`) and **Private bucket** (`firstrain-private`, vendor FSSAI/KYC docs, customer breakage claim photos, generated PDF invoices accessed via 5-min presigned GET URLs). |
| **Payments** | **Razorpay** | UPI, cards, netbanking, wallets in one modal. Prepaid-only at launch to prevent glass-jar COD RTO losses. |
| **Logistics** | **Shiprocket** (domestic) / **ShiprocketX · DHL · FedEx** (weekly intl export) / Local Riders | Pan-India dry/fragile courier aggregation, local fresh delivery zones, and weekly consolidated international export batches. |
| **Notifications** | **Meta WhatsApp Business API** + **Resend** (+ MSG91 SMS fallback) | Transactional receipts, WhatsApp OTPs, tracking alerts, and reorder nudges. |
| **Async Jobs & Crons** | **Inngest** (Event & Cron Functions) | Single unified runner for async jobs (PDF invoices, webhooks, notifications) AND all scheduled sweeps (reservation expiry, settlements, reconciliation, alerts, export batch lock) with automatic retries, step batching (`LIMIT 50`), and dead-letter visibility. |
| **Observability** | **Sentry** + Structured JSON Logs | Error tracing and request-correlated (`request_id`, `order_id`) logs. |

---

## 2. Supabase PostgreSQL Connection & Storage Hygiene

- **Dual Connection URLs & TLS:**
  - `DATABASE_URL` → Supabase **Supavisor Transaction Pooler** (port `6543`, `?pgbouncer=true`), configured via `node-postgres` (`pg`) + `drizzle-orm/node-postgres` with `max: 5` (`2` during static builds) and `@vercel/functions` `attachDatabasePool` so Vercel bursts never exhaust Postgres connections and idle sockets close cleanly on Fluid Compute suspension.
  - `DATABASE_CA_CERT` → Optional (recommended in production): Supabase Root CA PEM (`prod-ca-2021.crt`, `\n`-escaped) to enforce strict `rejectUnauthorized: true` TLS verification against Supavisor; non-Supabase remote hosts enforce `rejectUnauthorized: true` by default.
  - `DIRECT_URL` → Direct PostgreSQL connection (port `5432`), used **only** by `drizzle-kit migrate` (`npm run db:migrate`, tracked in `drizzle.__drizzle_migrations` for `0000`–`0009`+) and nightly backups. Always follow expand-then-contract ordering (deploy code that stops reading a column before dropping it in SQL).
- **500 MB Free-Tier Hygiene:**
  - Never store images, PDFs, or base64 blobs in PostgreSQL—always upload to Cloudflare R2 and store only object keys/URLs.
  - Prune raw JSON webhook/shipment payloads older than 90 days (or archive to private R2) so transactional tables stay lean.
- **Backups & Disaster Recovery (Nightly Encrypted `pg_dump` → Private R2):**
  - Supabase Free tier does not include automated backups or PITR. Run a scheduled **GitHub Actions nightly workflow (03:30 IST / 22:00 UTC)** connecting over `DIRECT_URL` (port `5432`) to execute `pg_dump --format=custom --no-owner`, encrypt with **AES-256 / `age`** (`BACKUP_ENCRYPTION_KEY`), and upload to private Cloudflare R2 (`s3://firstrain-private/backups/pg/YYYY-MM-DD.dump.enc`).
  - Retain 30 daily backups + 12 monthly snapshots via R2 lifecycle rules, and execute a **monthly automated restore test** into a temporary staging DB to verify backup integrity.
  - Note: Free-tier Supabase projects auto-pause after 7 days without SQL activity; production Inngest crons + nightly backups keep the database active, and upgrading to Supabase Pro (\$25/mo) adds always-on compute and PITR as order volume scales.

---

## 3. Next.js Repository & Route Group Structure

```text
src/
├── app/
│   ├── (store)/                  # Public storefront & Customer Account
│   │   ├── page.tsx              # Homepage (ISR)
│   │   ├── collections/[slug]/   # Category & seasonal campaign pages (ISR)
│   │   ├── products/[slug]/      # PDP with batch origin & PIN check
│   │   ├── batch/[batchCode]/    # Public QR batch traceability page
│   │   ├── cart/                 # Cart & free-shipping progress bar
│   │   ├── checkout/             # Guest/Auth checkout + Razorpay modal
│   │   ├── order-success/[id]/   # Polls order status (never trusts redirect)
│   │   ├── account/              # Orders, reorder, claims, wallet, addresses
│   │   ├── gifting/              # Corporate & festival bulk gifting inquiry
│   │   └── policies/             # Terms, Privacy, Shipping, Refund/Breakage
│   ├── (vendor)/vendor/          # Strictly vendor_id-scoped Vendor Portal
│   │   ├── page.tsx              # Pack queue & alerts
│   │   ├── orders/               # Vendor sub-orders, packing slips, labels
│   │   ├── products/             # Listings & harvest batch management
│   │   ├── payouts/              # Accrued vs. payable ledger & statements
│   │   └── profile/              # Village story, FSSAI, bank details
│   ├── (admin)/admin/            # Permission-gated Admin & Internal Ops
│   │   ├── page.tsx              # Today's Command Center (exception queues)
│   │   ├── orders/               # Parent & split vendor orders, refunds
│   │   ├── shipping/             # Bulk labels, manifests, NDR/RTO, weekly export batches
│   │   ├── catalog/              # Products, approvals, batches, bundles
│   │   ├── vendors/              # Onboarding, FSSAI alerts, commissions
│   │   ├── finance/              # GST packs, Razorpay recon, payout batches
│   │   ├── campaigns/            # Seasonal drops & promotions
│   │   ├── claims/               # Breakage/leakage photo review queue
│   │   ├── staff/                # User permission checklist & invitations
│   │   └── audit-logs/           # Immutable privileged action log
│   └── api/
│       ├── auth/[...all]/        # Better Auth catch-all handler (Phone OTP + OAuth)
│       ├── checkout/             # create-order, validate
│       ├── orders/[id]/status/   # Polled by /order-success/[id]
│       ├── shipping/             # quote (PIN/intl zone), export-batch/next
│       ├── shipments/book/       # Domestic courier booking, AWB & label PDF
│       ├── admin/export-batches/ # Lock weekly batch & bulk international manifest
│       ├── admin/refunds/        # Partial/full Razorpay refunds + Credit Notes
│       ├── admin/payouts/execute/# Vendor payout batch execution & UTR
│       ├── webhooks/             # razorpay, shiprocket, whatsapp
│       ├── uploads/              # presign (PUT) & signed-read (GET) for R2
│       └── inngest/              # Inngest serve endpoint (async jobs + all scheduled crons)
├── lib/
│   ├── auth/                     # auth.ts (Better Auth), permissions.ts, guards.ts
│   ├── db/                       # schema/, index.ts (Drizzle + Supavisor), tx helpers
│   ├── url/                      # snake_case query-param schemas (nuqs + Zod)
│   ├── payments/                 # Razorpay client, HMAC verification
│   ├── shipping/                 # Shiprocket client, volumetric weight calculator
│   ├── ledger/                   # Inventory, vendor, and wallet ledger services
│   ├── tax/                      # GST HSN/CGST/SGST/IGST & invoice/CN PDF
│   ├── storage/                  # Cloudflare R2 S3-compatible presign helpers
│   └── notifications/            # WhatsApp Cloud API, Resend & MSG91 SMS templates
├── stores/                       # Lean Zustand stores (cart drawer, checkout draft, delivery context)
└── components/                   # Shared UI primitives styled with brand tokens
```

---

## 4. Caching & Performance Strategy

- **Storefront Browsing (ISR):** Product pages, category pages, seasonal campaigns, and `/batch/[batchCode]` use Next.js Incremental Static Regeneration (`revalidateTag('product:' + id)`). Browsing traffic should barely hit PostgreSQL.
- **Dynamic Routes (No Cache):** Cart validation, PIN-code checks, Checkout, Razorpay webhooks, and all `/admin` and `/vendor` dashboards execute dynamically (`cache: 'no-store'`) against Supabase PostgreSQL.
- **Image Pipeline:** Serve public product images from Cloudflare R2 (`cdn.firstrainfarms.com`) through Cloudflare CDN / `next/image` with WebP/AVIF optimization. Upload directly from browser to R2 via presigned PUT URLs so large images never hit Vercel's 4.5 MB serverless payload limit.

---

## 5. URL State (`snake_case`), Browser Storage Boundaries & Zustand Architecture

Keep client state cleanly partitioned across four strict layers so URLs remain shareable, auth stays XSS-resistant, and React re-renders stay minimal:

| Layer | Mechanism | What Belongs Here | Never Store Here |
| :--- | :--- | :--- | :--- |
| **1. Public, Shareable UI State** | **`snake_case` URL Query Params** (`nuqs` + Zod validation in `src/lib/url/`) | Catalog/search filters (`category_slug`, `min_price`, `max_price`, `is_trial_size`, `shipping_type`, `packaging_type`, `in_stock_only`, `sort_by`, `page`, `search_query`), PDP selection (`variant_sku`, `delivery_country`, `delivery_pincode`), Admin/Vendor queue filters (`payment_status`, `fulfillment_status`, `return_claim_status`, `vendor_id`, `export_batch_id`, `date_from`, `date_to`), public API filters | Auth tokens, OTPs, session IDs, PII (`phone_e164`, `email`, addresses), Razorpay signatures, guest order tokens |
| **2. Security & Identity State** | **`HttpOnly; Secure; SameSite=Lax` Cookies** (server-set only) | Better Auth DB session (`better-auth.session_token`), anonymous server-cart token (`frf_guest_cart`), guest order status token (`frf_guest_order`), OAuth state/PKCE/CSRF cookies | Never copy into `localStorage`, `sessionStorage`, Zustand, or URL params |
| **3. Non-Sensitive Browser Preferences** | **`localStorage`** (via selective Zustand `persist`) | `destination_country_code`, `delivery_pincode`, `presentment_currency`, dismissed announcement banner ID, recent non-PII search keywords | Any auth/session token, PII, payment data, or authoritative prices/totals |
| **4. Ephemeral Client UI State** | **Zustand (`src/stores/`)** | Strictly cross-component client chrome & optimistic drafts (never duplicate Server Component data or URL filter state) | Never store secrets in persisted stores; never treat client cart prices as checkout truth |

### Lean Zustand Stores (`src/stores/`)
1. **`useCartDrawerStore` (in-memory, hydrated from PostgreSQL `carts`):** `is_open`, optimistic `items`, `is_syncing`, `free_shipping_remaining_paise`, `gift_mode_draft`. Keeps navbar cart badge, PDP *"Add to Cart"*, and slide-over Cart Drawer synchronized without React Context cascade re-renders.
2. **`useDeliveryContextStore` (selectively persisted to `localStorage`):** `destination_country_code`, `delivery_pincode`, `presentment_currency`, `is_location_modal_open`. Keeps header location selector, PDP PIN/export serviceability, and weekly international dispatch countdown banner in sync.
3. **`useCheckoutStore` (strictly in-memory — NEVER persisted):** `idempotency_key` (fresh UUID per attempt), `selected_address_id`, `apply_wallet`, `ddu_acknowledged`, short-lived `turnstile_token`, `razorpay_modal_open`.

---

## 6. `vercel.json` Baseline & Scheduled Jobs

All scheduled sweeps run inside **Inngest Cron Functions** (defined in `src/inngest/functions/` and served via `/api/inngest`) rather than `vercel.json` crons so every sweep gets automatic retries, `LIMIT 50` step checkpointing (avoiding 60s serverless timeouts), and dead-letter failure alerts. `vercel.json` stays minimal and pins compute to Mumbai:

```json
{
  "regions": ["bom1"]
}
```
*(See [Module 15](15-background-jobs-observability-and-security.md) for the complete Inngest cron schedule in IST/UTC.)*
