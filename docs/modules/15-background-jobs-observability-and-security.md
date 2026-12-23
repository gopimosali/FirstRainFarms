# Module 15: Background Jobs, Observability & Security

## 1. Unified Background Jobs & Inngest Cron Schedule

Run both event-driven async jobs and all scheduled sweeps inside **Inngest** (`/api/inngest`) for automatic retries, `LIMIT 50` step batching (no 60s serverless timeouts), and dead-letter alerting. **Never write `audit_logs` or `notification_logs` rows on no-op cron ticks** (protects Supabase storage):

| Job / Inngest Cron | Trigger | Responsibility |
| :--- | :--- | :--- |
| `order.post_payment` | Razorpay `payment.captured` (or 100% wallet checkout) | Generate gap-free GST or LUT Export PDF invoice (`fiscal_counters`), upload to private R2, record in `invoices_and_credit_notes`, send WhatsApp + deliverable Resend receipt, alert producers. |
| `shipment.status_changed` | Shiprocket webhook | Send WhatsApp tracking update; on `DELIVERED`, set `settlement_eligible_at = NOW() + INTERVAL '48 hours'`. |
| `cron.release_reservations` | Every 5 min (`*/5 * * * *`) | Batch (`LIMIT 50`, `FOR UPDATE SKIP LOCKED`) release expired 15-min `HELD` stock reservations, mark unpaid orders `EXPIRED`, post wallet `ORDER_REVERSAL`, and release `promotion_redemptions`. |
| `cron.settle_delivered_orders` | Every 2 hours (`0 */2 * * *`) | Post idempotent `ORDER_CREDIT` & `PLATFORM_COMMISSION` to `vendor_ledger_entries` after 48h domestic window (or `HUB_QC_PASSED` on exports) when `has_active_dispute = FALSE`. |
| `cron.reconcile_razorpay` | Daily (02:00 IST / 20:30 UTC) | Cross-check Razorpay captured payments vs. Supabase PostgreSQL `orders`; flag `PENDING`/`EXPIRED`/`PAID_REFUND_REQUIRED` mismatches. |
| `cron.expire_wallet_promos` | Daily (02:30 IST / 21:00 UTC) | FIFO-expire unspent promotional/goodwill wallet lots by appending explicit negative `EXPIRY` ledger rows (`expiry_processed_at = NOW()`). |
| `cron.expiry_alerts` | Daily (08:30 IST / 03:00 UTC) | Mark expired batches `EXPIRED`, flag batches expiring in `<30d`, alert `support_email` when First Rain Farms' platform FSSAI license (`storefront_settings.platform_compliance`) expires in `<30d`, and log info alerts for any optional producer FSSAI licenses expiring in `<30d`. |
| `cron.pickup_delay_alerts` | Daily (10:00 IST / 04:30 UTC) | Flag domestic shipments stuck in `READY_FOR_PICKUP` > 24 hours in Admin Shipping Console. |
| `cron.reorder_nudges` | Daily (10:00 IST / 04:30 UTC) | Send opt-in WhatsApp reorder links based on category consumption cycles (respecting `users.marketing_opt_in`). |
| `cron.lock_export_batches` | Daily (00:00 IST / 18:30 UTC) | Lock any `OPEN` weekly `export_dispatch_batches` whose `cutoff_at <= NOW()`, move attached `BATCHED_FOR_EXPORT` orders into Hub `PACKING`, and open next week's batch. |
| `cron.prune_raw_payloads` | Weekly (Sun 04:00 IST) | Null out `webhook_events.payload_json` and `shipment_events.raw_payload` older than 90 days to keep Supabase storage lean. |

### Nightly Encrypted Database Backups (`pg_dump` → Private Cloudflare R2)
- **GitHub Actions Scheduled Workflow (Daily 03:30 IST / 22:00 UTC):**
  1. Connects to Supabase via `DIRECT_URL` (port `5432`) and executes `pg_dump --format=custom --no-owner --no-acl`.
  2. Encrypts the dump using **`age` / AES-256** (`BACKUP_ENCRYPTION_KEY` stored in GitHub Secrets).
  3. Uploads to private Cloudflare R2 (`s3://firstrain-private/backups/pg/YYYY-MM-DD.dump.enc`).
  4. R2 lifecycle keeps **30 daily** + **12 monthly** encrypted backups; run a **monthly restore drill** into a disposable database to verify integrity.

---

## 2. Platform Operations Schema (PostgreSQL / Supabase)

```sql
CREATE TABLE webhook_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider     VARCHAR(30) NOT NULL, -- 'RAZORPAY', 'SHIPROCKET', 'WHATSAPP'
  event_id     VARCHAR(150) NOT NULL,
  event_type   VARCHAR(80) NOT NULL,
  payload_json JSONB NULL,           -- Pruned after 90 days for Supabase 500 MB storage hygiene
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, event_id)
);

CREATE TABLE audit_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NULL REFERENCES users(id),
  action        VARCHAR(80) NOT NULL,  -- e.g. 'PERMISSION_UPDATED', 'PAYOUT_EXECUTED', 'REFUND_ISSUED'
  entity_type   VARCHAR(50) NOT NULL,  -- e.g. 'USER', 'VENDOR', 'ORDER', 'BATCH', 'PAYOUT_BATCH'
  entity_id     UUID NOT NULL,
  before_json   JSONB NULL,
  after_json    JSONB NULL,
  ip_address    VARCHAR(64) NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC);
CREATE INDEX idx_audit_logs_actor ON audit_logs(actor_user_id, created_at DESC);
```

---

## 3. Security, Privacy & Database Controls

- **Webhook Integrity:** Verify HMAC signatures on Razorpay (`X-Razorpay-Signature`, timing-safe compare) and Shiprocket/WhatsApp webhooks; deduplicate via `webhook_events (provider, event_id)` with `ON CONFLICT DO NOTHING`.
- **Public vs. Private Media & Upload Security (Cloudflare R2):** Product/campaign images live in `firstrain-public` behind `cdn.firstrainfarms.com`. Vendor FSSAI/bank docs, customer claim photos, payout statements, and PDF invoices live in **`firstrain-private`** served strictly through 5-minute presigned GET URLs (`Content-Disposition: attachment` for PDFs) after permission/ownership verification.
  - **Upload Validation:** NEVER allow `image/svg+xml` uploads from users/vendors (XSS risk). Enforce strict `Content-Type` (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`), max `Content-Length` (5 MB photos / 10 MB PDFs) inside presigned PUT conditions, and server-generated UUID object keys.
- **HTTP Security Headers & Encryption:** Enforce strict `Content-Security-Policy` (allow-listing only `'self'`, `cdn.firstrainfarms.com`, `checkout.razorpay.com`, `challenges.cloudflare.com`, Google Fonts), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin` in `next.config.ts`. Encrypt `vendor_payout_accounts.account_number_enc` using **AES-256-GCM** with versioned keys (`v1:...`).
- **Session TTL & Step-Up Auth:** Use shorter session TTLs for `ADMIN`/`VENDOR` (12h idle / 7d max) vs. `CUSTOMER` (30d rolling); require Better Auth 2FA + step-up confirmation before vendor payouts, refunds > ₹10,000, bank verification, batch recalls, or `users:manage` mutations.
- **Anti-Abuse & Rate Limiting:** Enforce **Cloudflare WAF + Turnstile** (on Phone OTP & checkout) + **Upstash Redis** sliding-window rate limits on `/api/auth/phone-number/send-otp` (1/30s per phone, 5/hr per phone, 10/hr per IP), `/api/checkout/*`, and `/api/shipping/quote`.
- **Supabase Security Note:** Because all app database access flows through Next.js Server Components/Actions/Route Handlers via Drizzle + Supavisor (not direct browser PostgREST calls), **enable RLS with default-deny policies on all `public` tables** so Supabase's public `anon` key can never read or mutate tables directly.
- **Audit Logging (`audit_logs`):** Record every mutation to prices, stock adjustments, vendor commissions/bank details, FSSAI approvals, refunds, payouts, and `permission_user`.
- **India DPDP Act Readiness:** Collect explicit `marketing_opt_in` consent for promotional WhatsApp/email, minimize PII in logs, mask phone/email in error traces, and support customer data export/erasure requests (anonymizing PII on historical `orders` while retaining statutory GST invoice records for 8 years).

---

## 4. Observability

- **Sentry:** Capture unhandled exceptions in Server Components, Route Handlers, and client checkout with `order_id` and `user_id` tags (never log PII, OTP codes, or payment secrets).
- **Structured JSON Logs:** Emit `request_id`, `route`, `order_id`, `vendor_id`, `duration_ms`, and `outcome` on every API handler and background job.
