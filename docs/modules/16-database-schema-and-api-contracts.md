# Module 16: Master Database Schema & API Contracts

## 1. Consolidated Supabase PostgreSQL Table Directory (43 Tables)

Every table below has a complete PostgreSQL `CREATE TABLE` DDL in its respective module (Phase 3 adds `subscriptions`; initial Drizzle migration adds deferred FKs for `users.vendor_id` and `invitations.vendor_id` → `vendors(id)`):

| Domain | Count | Tables | Defined In |
| :--- | :---: | :--- | :--- |
| **Identity & RBAC (Better Auth)** | 6 | `users`, `accounts`, `sessions`, `verifications`, `invitations`, `permission_user` | Module 02 |
| **Vendors & Payouts** | 4 | `vendors`, `vendor_payout_accounts`, `vendor_payout_batches`, `vendor_ledger_entries` | Module 08 |
| **Catalog & Batches** | 4 | `categories`, `products`, `product_variants`, `product_batches` | Module 03 |
| **Inventory** | 2 | `inventory_reservations`, `inventory_movements` | Module 04 |
| **Cart, Orders, Refunds & Tax Docs** | 8 | `carts`, `orders`, `vendor_orders`, `order_items`, `claims`, `refunds`, `invoices_and_credit_notes`, `fiscal_counters` | Modules 05, 06, 11 |
| **Shipping & Exports** | 6 | `shipping_profiles`, `serviceable_pincodes`, `shipments`, `shipment_events`, `export_dispatch_batches`, `shipping_zone_rates` | Modules 07, 17 |
| **Promotions & Bundles** | 5 | `campaigns`, `promotions`, `promotion_redemptions`, `bundles`, `bundle_items` | Module 09 |
| **Customer Engagement** | 4 | `customer_wallet_entries`, `customer_addresses`, `product_reviews`, `product_waitlists` | Module 13 |
| **Platform & Ops** | 4 | `notification_logs`, `storefront_settings`, `webhook_events`, `audit_logs` | Modules 12, 14, 15 |

---

## 2. Core API Routes & Webhooks

**Query Parameter Convention:** All public and internal URL query parameters across pages and API routes MUST use **`snake_case`** (e.g., `?destination_country_code=US`, `?r2_key=...`, `?payment_status=PAID&fulfillment_status=UNFULFILLED&page=1`). Never pass auth tokens, guest order tokens, or PII in query strings—use `HttpOnly` cookies or POST request bodies.

| Method & Endpoint | Auth / Guard | Purpose |
| :--- | :--- | :--- |
| `GET/POST /api/auth/[...all]` | Turnstile + Redis Rate Limit | Better Auth handler (Phone OTP via WhatsApp/SMS, Google OAuth, future Instagram/Facebook/Apple, `HttpOnly` DB sessions, 2FA) |
| `POST /api/shipping/quote` | Public + Rate Limit | Validate domestic PIN or international country eligibility, group shipments, apply perishable cutoffs, calculate billable weight & GST (0% LUT for exports) |
| `GET /api/shipping/export-batch/next?destination_country_code=US` | Public | Return next `OPEN` weekly international export batch countdown, min order value, and corridor weight slabs |
| `POST /api/admin/export-batches/[id]/manifest` | `shipping:manage` | Generate Commercial Invoices/Packing Lists, book bulk ShiprocketX/DHL AWBs, record `master_awb`, notify batch buyers |
| `POST /api/checkout/create-order` | Public / Customer + Rate Limit | Re-validate cart & FSSAI status, expand bundles, commit short PG tx (FEFO + coupon + wallet hold), create Razorpay order *outside* DB tx with lazy retry/compensation |
| `GET /api/orders/[id]/status` | Session Owner / `frf_guest_order` Cookie | Polled by `/order-success/[id]` until webhook commits `PAID` (returns non-PII status fields only) |
| `POST /api/webhooks/razorpay` | HMAC-SHA256 Verified | Verify exact amount/currency, idempotently commit payment & stock, handle late-payment recovery, `refund.*`, and `payment.dispute.*` (`DISPUTE_HOLD`) |
| `POST /api/webhooks/shiprocket` | Token Verified | Record tracking events, roll up shipment/order status, start 48h settlement window on `DELIVERED` |
| `POST /api/shipments/book` | `orders:fulfill` (+ vendor scope) | Book courier via Shiprocket (or `MANUAL` fallback), save AWB & label PDF |
| `POST /api/uploads/presign` | Authenticated | Issue short-lived Cloudflare R2 PUT URL for product photos (public) or KYC/claim photos (private) |
| `GET /api/uploads/signed-read?r2_key=...` | Permission / Owner | Issue 5-min Cloudflare R2 GET URL for private invoices, credit notes, FSSAI docs, or claim photos |
| `POST /api/admin/refunds` | `orders:refund` | Idempotent `refunds` row, deterministic Razorpay→Wallet waterfall, gap-free GST Credit Note (`fiscal_counters`), vendor clawback if vendor fault |
| `POST /api/admin/payouts/execute` | `payouts:execute` (+ 2FA Phase 2) | Lock `vendors.id FOR UPDATE`, verify `bank_verified = TRUE`, create idempotent payout batch, record UTR, post `PAYOUT_SETTLEMENT`, generate PDF statement |
| `GET /api/feeds/meta-catalog.xml` | Public (ISR/CDN Cached) | Meta Commerce / Instagram Shop / WhatsApp Catalog product feed (in-stock, FSSAI-valid) |
| `GET /api/feeds/google-merchant.xml` | Public (ISR/CDN Cached) | Google Merchant Center / free Google Shopping feed |
| `GET/POST/PUT /api/inngest` | Inngest Signing Key | Unified handler for all async background jobs and scheduled cron sweeps |

---

## 3. Environment Variables Checklist (`.env.example`)

```env
# App
NEXT_PUBLIC_APP_URL=https://firstrainfarms.com
NODE_ENV=production

# Database (Supabase PostgreSQL - ap-south-1 Mumbai)
# Runtime: Supavisor Transaction Pooler (port 6543, use prepare: false in postgres.js)
DATABASE_URL=postgresql://postgres.[project-ref]:[password]@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true
# Migrations only (drizzle-kit): Direct connection (port 5432)
DIRECT_URL=postgresql://postgres:[password]@db.[project-ref].supabase.co:5432/postgres

# Better Auth & OAuth Providers
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=https://firstrainfarms.com
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
# Phase 3 Social Logins:
# INSTAGRAM_CLIENT_ID= / INSTAGRAM_CLIENT_SECRET=
# FACEBOOK_CLIENT_ID= / FACEBOOK_CLIENT_SECRET=
# APPLE_CLIENT_ID= / APPLE_CLIENT_SECRET=

# Cloudflare Turnstile (Anti-OTP-Pumping & Bot Guard)
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=

# Razorpay
NEXT_PUBLIC_RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=

# Shiprocket (Domestic) & ShiprocketX / International Export
SHIPROCKET_EMAIL=
SHIPROCKET_PASSWORD=
SHIPROCKET_WEBHOOK_TOKEN=
EXPORT_IEC_CODE=
EXPORT_GST_LUT_NUMBER=
EXPORT_FDA_FACILITY_REG=

# Cloudflare R2 (Public & Private Buckets)
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_PUBLIC_BUCKET=firstrain-public
R2_PUBLIC_CDN_URL=https://cdn.firstrainfarms.com
R2_PRIVATE_BUCKET=firstrain-private

# Upstash Redis (Rate Limit, OTP Throttling & PIN Cache)
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

# Notifications (WhatsApp Primary + Resend Email + MSG91 SMS OTP Fallback)
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ACCESS_TOKEN=
RESEND_API_KEY=
MSG91_AUTH_KEY=
MSG91_OTP_TEMPLATE_ID=

# App Field Encryption & Nightly R2 Backup Encryption
BANK_ENCRYPTION_KEY=
BACKUP_ENCRYPTION_KEY=

# Jobs (Inngest Events + Crons) & Observability
INNGEST_EVENT_KEY=
INNGEST_SIGNING_KEY=
SENTRY_DSN=
```
