# AGENTS.md — First Rain Farms Engineering Rules

You are working on **First Rain Farms (`FirstRainFarms.com`)**, a multi-vendor Indian D2C food e-commerce platform built as a Next.js App Router modular monolith on **Vercel (`bom1` Mumbai)**, **Supabase PostgreSQL (`ap-south-1` Mumbai)** with **Drizzle ORM**, **Better Auth**, and **Cloudflare R2**.

## Mandatory Architectural Invariants (NEVER Violate)

1. **Money & Math:** Always store and calculate currency in integer **paise** (`INTEGER`/`BIGINT`) and percentages in **basis points** (`bps`, `500` = 5%). Never use floats for money, tax, or commissions. For intra-state GST splits (`CGST` + `SGST`), use integer division with remainder (`cgst = Math.floor(gst / 2)`, `sgst = gst - cgst`).
2. **Auth, Permissions & Scoping:**
   - Use **Better Auth** with **database-backed sessions** in Supabase PostgreSQL (`sessions` table)—never JWT-only sessions.
   - Support **Phone OTP (WhatsApp-first + SMS fallback)** and **Google OAuth** for `CUSTOMER` accounts (plus future Instagram/Facebook/Apple social logins). Keep **Google OAuth (verified email) mandatory** for all Staff and Vendor accounts—never allow Phone OTP elevation to privileged roles.
   - Protect OTP send endpoints with **Cloudflare Turnstile** and Redis sliding-window rate limits to prevent OTP pumping.
   - All permission keys live in `src/lib/auth/permissions.ts` (`PERMISSIONS` `as const`) and are persisted in `permission_user` (`VARCHAR(80)`). Never create `user_roles`, `roles`, or PostgreSQL `ENUM` permission columns.
   - Always check `requirePermission(...)` inside every Server Action, Server Component, and Route Handler—never rely on `middleware.ts` alone.
   - Always enforce `vendor_id` row scoping (`requireVendorScope`) for vendor users so one producer can never read or mutate another producer's data.
3. **Database & Storage Hygiene:**
   - Use Supabase's **Supavisor Transaction Pooler** (`DATABASE_URL`, port `6543`, `prepare: false` in `postgres.js`) for serverless runtime and `DIRECT_URL` (port `5432`) for Drizzle migrations only.
   - Store all binary assets (product photos, KYC/FSSAI docs, claim photos, PDF invoices) in **Cloudflare R2** (public vs. private buckets via presigned URLs)—never in PostgreSQL.
4. **Order States & Snapshots:**
   - Never collapse orders into one `status` column. Maintain independent `payment_status`, `fulfillment_status`, and `return_claim_status` on both `orders` and `vendor_orders`.
   - Never join historical receipts or GST invoices back to live `products` prices. Always read/write immutable snapshots on `order_items` (including expanded bundle components and multi-batch FEFO splits).
5. **Atomic Inventory & Append-Only Ledgers:**
   - Never do read-then-write stock decrements. Use conditional atomic SQL updates (`WHERE (on_hand - reserved) >= $1`) inside a PostgreSQL transaction and log `inventory_movements`.
   - Never mutate vendor or customer wallet balances directly; append rows to `vendor_ledger_entries` or `customer_wallet_entries`.
   - Always reverse held `wallet_used_paise` (`ORDER_REVERSAL`) whenever an unpaid order expires or fails.
   - Never auto-restock RTO food packages.
6. **Payments & Webhooks:**
   - Never trust browser redirects or client-sent cart totals. Recalculate everything from PostgreSQL, enforce `idempotency_key`, verify HMAC signatures on webhooks, and deduplicate via `webhook_events`.
   - Handle late Razorpay `payment.captured` webhooks arriving after the 15-min reservation expiry by attempting atomic stock re-reservation—or flagging/auto-refunding if stock is gone.
   - Launch **Prepaid-Only** (UPI/Cards/Netbanking/Wallet) to avoid high glass-jar COD RTO losses.
7. **International Weekly Export Shipping:**
   - Route all international orders (`destination_country_code != 'IN'`) through `HUB_CONSOLIDATED` and attach them to an `OPEN` weekly `export_dispatch_batches` record (`fulfillment_status = 'BATCHED_FOR_EXPORT'` until weekly cutoff locks).
   - Enforce `products.is_export_eligible`, `restricted_country_codes`, and `min_shippable_days_intl` (60–90d) at cart/checkout.
   - Treat exports as **Zero-Rated (`0%` GST under LUT)** with `EXPORT_INVOICE` + Commercial Invoice PDF; keep all ledgers in integer **INR paise** while snapshotting `presentment_currency`/`presentment_total_minor`/`fx_rate_snapshot`.
   - Never RTO international parcels (abandon on unresolvable NDR) and never air-reship standalone broken jars (refund/wallet/next-order credit); settle village vendors on `HUB_QC_PASSED` for export orders.
8. **Brand Identity (`docs/BRANDING.md`):** Tagline *"Life Grows Here, Naturally."* · Colors: Cream `#F4EEE1`, Forest `#1E3F32`, Terracotta `#A65A38`, Sage `#6E8473`, Ochre `#C98A4B` · Fonts: `Libre Baskerville` (headings), `DM Sans` (body), `Lora` (accents). Use web-optimized logos/banners from `public/brand/` and icons from `public/`.
9. **Audit, Compliance & Soft Deletes:** Never hard-delete core entities. Log all privileged admin/finance/permission mutations to `audit_logs`. Auto-gate vendors whose `fssai_expires_at < CURRENT_DATE` from new storefront checkouts.

## Modular Skills Index

Before implementing a feature, load the relevant skill in `.agents/skills/`:
- `first-rain-architecture` — Next.js App Router layout, Supabase Postgres/Drizzle pooling, Cloudflare R2 uploads, ISR caching, brand UI
- `rbac-and-security` — Better Auth DB sessions, Phone OTP + Google + future social logins, `permission_user`, invites, row scoping, audit logs
- `checkout-and-payments` — Cart validation, FEFO atomic reservations, Razorpay orders & webhooks, late-payment recovery, wallet holds, refunds
- `shipping-and-fulfillment` — Hybrid fulfillment, PIN checks, volumetric weight, Shiprocket, NDR/RTO, perishable cutoffs, weekly international export batches
- `vendor-ledger-and-gst` — Double-entry vendor payouts, `HUB_QC_PASSED` export settlements, GST HSN/CGST/SGST/IGST, zero-rated LUT export invoices, TCS/TDS hooks, invoices & credit notes
- `promotions-and-seasonal` — Campaigns, non-stackable coupons, atomic coupon limits, expanded bundles, QR batch pages
- `testing-and-edge-cases` — Race conditions, late webhooks, partial refunds, expired batches, FSSAI expiry, RBAC isolation
