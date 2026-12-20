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
| **Async Jobs** | **Inngest** or **Upstash QStash** + Vercel Cron | Background retries for webhooks, PDF generation, reservation expiry, settlement sweeps, and nightly reconciliation. |
| **Observability** | **Sentry** + Structured JSON Logs | Error tracing and request-correlated (`request_id`, `order_id`) logs. |

---

## 2. Supabase PostgreSQL Connection & Storage Hygiene

- **Dual Connection URLs:**
  - `DATABASE_URL` → Supabase **Supavisor Transaction Pooler** (port `6543`, `?pgbouncer=true`), configured in `postgres.js` with `prepare: false` and `max: 1`–`5` per serverless isolate so Vercel bursts never exhaust Postgres connections.
  - `DIRECT_URL` → Direct PostgreSQL connection (port `5432`), used **only** by `drizzle-kit migrate` in CI/local runs.
- **500 MB Free-Tier Hygiene:**
  - Never store images, PDFs, or base64 blobs in PostgreSQL—always upload to Cloudflare R2 and store only object keys/URLs.
  - Prune raw JSON webhook/shipment payloads older than 90 days (or archive to private R2) so transactional tables stay lean.
  - Note: Free-tier Supabase projects auto-pause after 7 days without SQL activity. Production Vercel crons keep the live database awake; upgrade to Supabase Pro before launch for always-on compute, automated daily backups, and point-in-time recovery (PITR).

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
│       └── cron/                 # release-reservations, settle-delivered-orders,
│                                 # reconcile-razorpay, expiry-alerts,
│                                 # pickup-delay-alerts, reorder-nudges,
│                                 # lock-export-batches
├── lib/
│   ├── auth/                     # auth.ts (Better Auth), permissions.ts, guards.ts
│   ├── db/                       # schema/, index.ts (Drizzle + Supavisor), tx helpers
│   ├── payments/                 # Razorpay client, HMAC verification
│   ├── shipping/                 # Shiprocket client, volumetric weight calculator
│   ├── ledger/                   # Inventory, vendor, and wallet ledger services
│   ├── tax/                      # GST HSN/CGST/SGST/IGST & invoice/CN PDF
│   ├── storage/                  # Cloudflare R2 S3-compatible presign helpers
│   └── notifications/            # WhatsApp Cloud API, Resend & MSG91 SMS templates
└── components/                   # Shared UI primitives styled with brand tokens
```

---

## 4. Caching & Performance Strategy

- **Storefront Browsing (ISR):** Product pages, category pages, seasonal campaigns, and `/batch/[batchCode]` use Next.js Incremental Static Regeneration (`revalidateTag('product:' + id)`). Browsing traffic should barely hit PostgreSQL.
- **Dynamic Routes (No Cache):** Cart validation, PIN-code checks, Checkout, Razorpay webhooks, and all `/admin` and `/vendor` dashboards execute dynamically (`cache: 'no-store'`) against Supabase PostgreSQL.
- **Image Pipeline:** Serve public product images from Cloudflare R2 (`cdn.firstrainfarms.com`) through Cloudflare CDN / `next/image` with WebP/AVIF optimization. Upload directly from browser to R2 via presigned PUT URLs so large images never hit Vercel's 4.5 MB serverless payload limit.

---

## 5. `vercel.json` Baseline

All cron expressions are in **UTC** (IST = UTC + 05:30):

```json
{
  "regions": ["bom1"],
  "crons": [
    { "path": "/api/cron/release-reservations", "schedule": "*/5 * * * *" },
    { "path": "/api/cron/settle-delivered-orders", "schedule": "0 */2 * * *" },
    { "path": "/api/cron/reconcile-razorpay", "schedule": "30 20 * * *" },
    { "path": "/api/cron/expiry-alerts", "schedule": "0 3 * * *" },
    { "path": "/api/cron/pickup-delay-alerts", "schedule": "30 4 * * *" },
    { "path": "/api/cron/reorder-nudges", "schedule": "30 4 * * *" },
    { "path": "/api/cron/lock-export-batches", "schedule": "30 18 * * *" }
  ]
}
```
*(Cron schedules: `reconcile-razorpay` = 02:00 IST; `expiry-alerts` = 08:30 IST; `pickup-delay-alerts` & `reorder-nudges` = 10:00 IST; `lock-export-batches` = 00:00 IST daily sweep to lock any elapsed weekly export cutoff. Verify `Authorization: Bearer ${CRON_SECRET}` on every cron route.)*
