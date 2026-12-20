# Module 15: Background Jobs, Observability & Security

## 1. Background Jobs & Cron Schedule

Offload slow or external-API work from user requests using **Inngest** or **Upstash QStash** (plus Vercel Cron for scheduled sweeps; every cron route verifies `Authorization: Bearer ${CRON_SECRET}`):

| Job / Cron | Trigger | Responsibility |
| :--- | :--- | :--- |
| `order.post_payment` | Razorpay `payment.captured` (or 100% wallet checkout) | Generate sequential GST PDF invoice, upload to private R2, record in `invoices_and_credit_notes`, send WhatsApp + Resend receipt, alert vendors. |
| `shipment.status_changed` | Shiprocket webhook | Send WhatsApp tracking update; on `DELIVERED`, set `settlement_eligible_at = NOW() + INTERVAL '48 hours'`. |
| `cron.release_reservations` | Every 5 min | Release expired 15-min `HELD` stock reservations, mark unpaid orders `EXPIRED`, post wallet `ORDER_REVERSAL`, and release `promotion_redemptions`. |
| `cron.settle_delivered_orders` | Every 2 hours | Post `ORDER_CREDIT`, `PLATFORM_COMMISSION`, and any applicable `TCS_DEDUCTION`/`TDS_DEDUCTION` to `vendor_ledger_entries` after the 48h claim window closes. |
| `cron.reconcile_razorpay` | Daily (02:00 IST / 20:30 UTC) | Cross-check Razorpay captured payments vs. Supabase PostgreSQL `orders`; flag `PENDING`/`EXPIRED`/`PAID_REFUND_REQUIRED` mismatches. |
| `cron.expiry_alerts` | Daily (08:30 IST / 03:00 UTC) | Mark expired batches `EXPIRED`, flag batches expiring in `<30d`, flag vendor FSSAI licenses expiring in `<30d`, and enforce FSSAI auto-gate if `fssai_expires_at < CURRENT_DATE`. |
| `cron.pickup_delay_alerts` | Daily (10:00 IST / 04:30 UTC) | Flag shipments stuck in `READY_FOR_PICKUP` > 24 hours in Admin Shipping Console. |
| `cron.reorder_nudges` | Daily (10:00 IST / 04:30 UTC) | Send opt-in WhatsApp reorder links based on category consumption cycles (respecting `users.marketing_opt_in`). |
| `cron.lock_export_batches` | Daily (00:00 IST / 18:30 UTC) | Lock any `OPEN` weekly `export_dispatch_batches` whose `cutoff_at <= NOW()`, move attached `BATCHED_FOR_EXPORT` orders into Hub `PACKING`, and open next week's batch. |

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
- **Public vs. Private Media (Cloudflare R2):** Product/campaign images live in `firstrain-public` behind `cdn.firstrainfarms.com`. Vendor FSSAI/bank docs, customer claim photos, payout statements, and PDF invoices live in **`firstrain-private`** served strictly through 5-minute presigned GET URLs after permission/ownership verification.
- **Anti-Abuse & Rate Limiting:** Enforce **Cloudflare WAF + Turnstile** (on Phone OTP & checkout) + **Upstash Redis** sliding-window rate limits on `/api/auth/phone-number/send-otp` (1/30s per phone, 5/hr per phone, 10/hr per IP), `/api/checkout/*`, and `/api/shipping/quote`.
- **Supabase Security Note:** Because all app database access flows through Next.js Server Components/Actions/Route Handlers via Drizzle + Supavisor (not direct browser PostgREST calls), **enable RLS with default-deny policies on all `public` tables** so Supabase's public `anon` key can never read or mutate tables directly.
- **Audit Logging (`audit_logs`):** Record every mutation to prices, stock adjustments, vendor commissions/bank details, FSSAI approvals, refunds, payouts, and `permission_user`.
- **India DPDP Act Readiness:** Collect explicit `marketing_opt_in` consent for promotional WhatsApp/email, minimize PII in logs, mask phone/email in error traces, and support customer data export/erasure requests (anonymizing PII on historical `orders` while retaining statutory GST invoice records for 8 years).

---

## 4. Observability

- **Sentry:** Capture unhandled exceptions in Server Components, Route Handlers, and client checkout with `order_id` and `user_id` tags (never log PII, OTP codes, or payment secrets).
- **Structured JSON Logs:** Emit `request_id`, `route`, `order_id`, `vendor_id`, `duration_ms`, and `outcome` on every API handler and background job.
