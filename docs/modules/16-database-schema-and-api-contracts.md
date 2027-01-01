# Module 16: Master Database Schema & API Contracts

## 1. Consolidated Supabase PostgreSQL Table Directory (45 Tables · 5 Migrations `0000`–`0004`)

Every table below has a complete PostgreSQL DDL across registered Drizzle migrations `0000`–`0004` (verified with `npm run db:check`, default-deny RLS on all 45 tables, and append-only `BEFORE UPDATE OR DELETE` immutability triggers on `audit_logs`, `inventory_movements`, `vendor_ledger_entries`, and `customer_wallet_entries`):

| Domain | Count | Tables | Defined In |
| :--- | :---: | :--- | :--- |
| **Identity & RBAC (Better Auth)** | 6 | `users`, `accounts`, `sessions`, `verifications`, `invitations`, `permission_user` | Module 02 |
| **Vendors & Payouts** | 4 | `vendors`, `vendor_payout_accounts`, `vendor_payout_batches`, `vendor_ledger_entries` | Module 08 |
| **Catalog & Batches** | 4 | `categories`, `products`, `product_variants`, `product_batches` | Module 03 |
| **Inventory** | 2 | `inventory_reservations`, `inventory_movements` | Module 04 |
| **Cart, Orders, Refunds & Tax Docs** | 8 | `carts`, `orders`, `vendor_orders`, `order_items`, `claims`, `refunds`, `invoices_and_credit_notes`, `fiscal_counters` | Modules 05, 06, 11 |
| **Shipping & Exports** | 6 | `shipping_profiles`, `serviceable_pincodes`, `shipments`, `shipment_events`, `export_dispatch_batches`, `shipping_zone_rates` | Modules 07, 17 |
| **Promotions & Bundles** | 5 | `campaigns`, `promotions`, `promotion_redemptions`, `bundles`, `bundle_items` | Module 09 |
| **Customer Engagement** | 6 | `customer_wallet_entries`, `customer_addresses`, `product_reviews`, `product_review_votes`, `product_waitlists`, `seasonal_product_interests` | Module 13 |
| **Platform, Media & Ops** | 6 | `uploads`, `domain_outbox_events`, `notification_logs`, `storefront_settings`, `webhook_events`, `audit_logs` | Modules 12, 14, 15 |

---

## 2. Live API Routes & Webhooks

**Query Parameter Convention:** All public and internal URL query parameters across pages and API routes MUST use **`snake_case`** (e.g., `?destination_country_code=US`, `?queue=pending_payment`, `?type=gst`, `?page=1`). Never pass auth tokens, guest order tokens, or PII in query strings—use `HttpOnly` cookies or POST request bodies.

| Method & Endpoint | Auth / Guard | Purpose |
| :--- | :--- | :--- |
| `GET/POST /api/auth/[...all]` | Better Auth + Redis Rate Limit | Better Auth handler (Google OAuth, Email OTP & Phone OTP verification, `HttpOnly` DB sessions); direct `/api/auth/phone-number/send-otp` & `/api/auth/email-otp/send-verification-otp` bypasses are blocked with `403`; Staff/Vendor Email OTP blocked with `403` |
| `POST /api/auth/otp/send` | Turnstile + Fail-Closed Redis | Guarded `+91` WhatsApp/SMS OTP sender |
| `POST /api/auth/otp/email/send` | Turnstile + Fail-Closed Redis | Guarded Email OTP sender via Microsoft Graph / Resend (blocks Staff/Vendor accounts — Google OAuth mandatory) |
| `POST /api/auth/step-up` | Authenticated Google Re-auth | Stamps `sessions.step_up_verified_at` for high-risk refunds, payouts & staff permission changes |
| `GET/PATCH /api/account/profile` | Authenticated Active User + Rate Limit | Reads and updates the signed-in user's own name, phone (normalized E.164, unique, preserves contact invariant), and marketing opt-in |
| `GET/POST /api/account/addresses` & `PATCH/DELETE /api/account/addresses/[id]` | Authenticated Active User + Rate Limit (strict `user_id` scope) | Reads profile/saved delivery addresses/last-order fallback for checkout auto-fill; creates (max 10, deduplicated), edits, deletes, and manages default address atomically with `users.id FOR UPDATE` |
| `POST /api/account/close` | Authenticated Customer + Rate Limit | Soft-closes customer account (`status = 'SUSPENDED'`, revokes all sessions, logs `ACCOUNT_CLOSED` in `audit_logs`, clears cookies); blocks Staff/Vendor (`403`) and in-flight paid orders (`409`) |
| `POST /api/invitations/accept` | Verified Google OAuth | Atomically claims an open invitation (`accepted_at IS NULL`) and grants template permissions |
| `GET/POST /api/cart` | Authenticated User or Signed `HttpOnly` `frf_guest_cart` Cookie | Server-side cart backed by `public.carts` with atomic guest→user cart merge on login, live stock caps, and DB upsell resolution |
| `POST /api/cart/share` & `GET/POST /api/cart/share/[code]` | Public / Customer + Redis Rate Limit | Creates and loads 7-day Upstash Redis-only shareable cart links (zero DB writes, zero cached prices/PII); live-hydrates stock/prices from PostgreSQL and applies in `replace` or `merge` mode |
| `POST /api/products/[productId]/interest` | Public + Turnstile + Redis Rate Limit | Captures customer full name and email showing interest in an approved seasonal product (idempotent pending upsert per `(product_id, email)`, sends confirmation email on new signup) |
| `GET /api/admin/seasonal-interest/export` | `customers:read` (platform-only) | Downloads formula-safe RFC-4180 CSV of seasonal product interest signups (`?product_id`, `?status`, `?search_query`) |
| `POST /api/admin/seasonal-interest/notify` | `promotions:manage` (platform-only) | Sends harvest-open alert emails to pending interested buyers for a seasonal product (or marks notified only) and logs `SEASONAL_INTEREST_NOTIFIED` in `audit_logs` |
| `GET /api/products/[productId]/reviews` | Public (+ optional session) | Returns published verified reviews, star histogram, average rating, and authenticated buyer's delivered-purchase eligibility |
| `POST /api/reviews` | Authenticated Buyer + Verified Delivery + Rate Limit | Submits 1 verified review per `DELIVERED` & `PAID` `order_item_id` (blocks non-buyers, undelivered/cancelled/refunded orders, duplicates, and vendor self-reviews); enters `PENDING` moderation |
| `PATCH /api/reviews/[id]` | Review Author + Rate Limit | Updates buyer's own review and returns it to `PENDING` moderation |
| `POST /api/reviews/[id]/helpful` | Authenticated User + Rate Limit | Toggles 1 deduplicated helpful vote per published review (blocks voting on own review) |
| `POST /api/admin/reviews/[id]/moderate` | `reviews:moderate` (platform-only) | Publishes/hides reviews, promotes verified `review_photo` uploads from private quarantine to public CDN, saves moderation note, and logs `audit_logs` |
| `POST /api/vendor/reviews/[id]/reply` | `products:write` (`requireVendorScope`) | Publishes or updates village producer reply strictly on `PUBLISHED` reviews of the vendor's own products |
| `GET /api/shipping/pincode?pincode=...&product_id=...` | Public + Rate Limit | Live PIN serviceability, dispatch mode, distance km (server-side vendor `pickup_pincode` resolution when `product_id` is passed), and local-fresh check against `serviceable_pincodes` |
| `POST /api/shipping/quote` | Public + Rate Limit | Validate domestic PIN or international country eligibility, volumetric weight, export weight caps & GST |
| `GET /api/shipping/export-batch/next` | Public | Next `OPEN` weekly international export batch countdown & corridor weight slabs |
| `GET /api/checkout/payment-methods` | Public (No-Store) | Returns non-sensitive live Razorpay checkout availability driven by `/admin/settings` and Razorpay key configuration |
| `POST /api/checkout/check-account` | Public Guest Pre-Check + Redis Rate Limit (`15 / 10m`) | Checks whether guest-entered mobile or deliverable email matches an existing account (returns boolean `requires_login` only, zero PII leaked) so returning shoppers sign in first with cart preserved |
| `POST /api/checkout/create-order` | Public / Customer + Rate Limit | Re-validate cart, PIN, FSSAI & coupon scope; enforces `409 EXISTING_ACCOUNT_LOGIN_REQUIRED` for guests entering existing contact; commits short PG tx (15-min FEFO hold + wallet hold) and creates Razorpay order outside DB tx |
| `POST /api/checkout/verify-razorpay` | Owner / `frf_guest_order` Cookie + Rate Limit | Tamper-proof instant post-checkout verification: verifies Razorpay HMAC-SHA256 signature + authoritative `GET /v1/payments/{id}` outside DB tx, then runs shared `FOR UPDATE` capture & GST invoice issuance |
| `GET /api/orders/[id]/status` | Owner / `frf_guest_order` Cookie | Non-PII order status & verified payment/fulfillment state for `/order-success/[id]` (supports rate-limited `?sync=1` Razorpay self-healing check) |
| `POST /api/orders/track` | Public + Rate Limit | Public Order # + mobile number lookup returning fulfillment & shipment AWB tracking for `/track` |
| `POST /api/admin/orders/cancel-unpaid` | `payments:verify` | Releases held FEFO reservations, reverses held wallet credits, marks order cancelled |
| `POST /api/admin/orders/dispatch` | `orders:fulfill` | Records manual courier & AWB (`provider = 'MANUAL'`) into `shipments` + `shipment_events` |
| `POST /api/admin/orders/deliver` | `orders:fulfill` | Marks order delivered and starts 48h domestic vendor settlement clock |
| `GET /api/admin/shipping/radius` | `shipping:manage` | Offline 19,238-PIN India radius search around any PIN or lat/lng, annotated with active status & `MANUAL` / `SHIPROCKET` dispatch mode |
| `GET/POST/DELETE /api/admin/shipping/pincodes` | `shipping:manage` | Manage serviceable PIN codes, `local_fresh_ok`, `dispatch_mode` (`MANUAL` / `SHIPROCKET`), optional per-zone origin PIN/lat/lng, and `clear_origin` reset to Auto Vendor/Hub origin |
| `GET/PUT /api/admin/shipping/rules` | `shipping:manage` | Read & save km-based domestic distance slabs (separate `MANUAL` and `SHIPROCKET` bands), default hub origin, vendor pickup auto-origin mode (`vendor_origin_scope`), and road multiplier (`domestic_shipping_rules`) |
| `GET /api/admin/orders/[id]/invoice` | `orders:read` | Renders printable statutory GST Tax Invoice / Zero-Rated Export Invoice from immutable snapshots |
| `POST /api/admin/refunds` | `orders:refund` (+ Step-Up) | 3-phase recoverable refund state machine, Razorpay→Wallet waterfall, gap-free GST Credit Note |
| `GET /api/admin/reports/export?type=orders\|gst` | `reports:view` | Downloads RFC-4180 CSV for Orders or GSTR-1 Table-12 GST HSN Pack |
| `POST /api/console/products` & `PATCH /api/console/products/[id]` | `products:write` (+ vendor scope) | Transactional 3-column Product Editor API (multi-variation upsert, opening FEFO harvest batches, role-enforced approval status, duplicate SKU/slug guards) |
| `POST /api/console/products/[id]/mto-window` | `products:write` (+ vendor scope) | 1-click Pause (`CLOSED`) or Reopen Made-to-Order harvest windows with audit logging & storefront cache revalidation |
| `POST /api/uploads/presign` & `POST /api/uploads/verify` | Authenticated (`media:manage` / `products:write` / `vendors:manage` for catalog/KYC; `reviews:moderate` for `review_photo` promotion) | R2 private quarantine presigned PUT, magic-byte verification (rejects spoofed SVG/MIME), and CDN promotion |
| `POST /api/webhooks/razorpay` | HMAC-SHA256 Verified | Atomic `webhook_events` dedupe, exact amount/currency check, all-or-nothing late-payment stock/wallet recovery, `refund.*`, `payment.dispute.*` (`DISPUTE_HOLD`) |
| `POST /api/webhooks/shiprocket` | Token Verified | Atomic tracking events & 48h settlement window trigger on `DELIVERED` |
| `GET /api/feeds/meta-catalog.xml` & `google-merchant.xml` | Public (ISR/CDN Cached) | In-stock, approved product feeds (returns `503` on DB outage in prod, plain text descriptions + MRP/sale price) |
| `GET /api/og/harvest-share?p=...&more=...&format=og\|story` | Public (CDN Cached) | Dynamic 1200×630 JPEG OG card (<100 KB, featuring highest-amount product + up to 2 companion products) and 1080×1920 Instagram/WhatsApp Status Story card for post-order word-of-mouth sharing |
| `GET/POST/PUT /api/inngest` | Inngest Signing Key | Unified handler for scheduled crons (reservation expiry, wallet FIFO expiry, vendor settlement, outbox dispatch, export batch lock) |
| `GET /api/health` | Public (Fail-Open Rate Limit) | Cheap `SELECT 1` DB + Upstash Redis connectivity probe |

---

## 3. Environment Variables Checklist (`.env.example`)

```env
# App
NEXT_PUBLIC_APP_URL=https://firstrainfarms.com
NODE_ENV=production

# Database (Supabase PostgreSQL - ap-south-1 Mumbai)
# Runtime: Supavisor Transaction Pooler (port 6543, node-postgres `pg` driver)
DATABASE_URL=postgresql://postgres.[project-ref]:[password]@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true
# Optional (recommended in production): Supabase Root CA PEM (prod-ca-2021.crt) with \n escapes for strict TLS verification
DATABASE_CA_CERT=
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

# Notifications (WhatsApp Primary + Microsoft Graph Mail / Resend Email + MSG91 SMS OTP Fallback)
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ACCESS_TOKEN=
EMAIL_PROVIDER=microsoft
MICROSOFT_TENANT_ID=
MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=
MICROSOFT_MAIL_FROM=hello@firstrainfarms.com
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
