# Module 12: Notifications & Communications (WhatsApp + Email + SMS)

## 1. Channels & Providers

- **Primary Indian Transactional & OTP Channel:** **Meta WhatsApp Business API** (Cloud API, or Interakt/Wati/Gupshup) for Phone OTP sign-ins (Authentication template, no TRAI DLT wait), order confirmations, invoice links, tracking alerts, and opt-in reorder nudges.
- **Transactional Email:** **Resend** (React Email templates using `/brand/logos/logo-horizontal-light.png` and brand tokens `#F4EEE1` / `#1E3F32` / `#A65A38` / `#6E8473` / `#C98A4B`) sent **only** when `isDeliverableEmail(user/order)` passes (`email IS NOT NULL`, `email_is_synthetic = FALSE`, and not ending in `.internal`) so Better Auth phone-only placeholder emails never bounce.
- **SMS Fallback (Phone OTP):** **MSG91** / **Fast2SMS** (once TRAI DLT registration + OTP template are approved) as a secondary *"Send via SMS instead"* option after 30s for shoppers not on WhatsApp.
- **Phone-Only Customer Rule:** Because shoppers can sign up with **Phone OTP only** (`users.email IS NULL`), **WhatsApp + `/account/orders/[id]` must always be self-sufficient** for order confirmation, tracking links, and downloading GST Invoice / Credit Note PDFs (via authenticated 5-min signed R2 URLs).
- **Async Delivery:** Never block checkout or webhooks waiting on Resend or WhatsApp APIs—enqueue every notification via the background job runner (Inngest / Upstash QStash) with exponential backoff retries. *(Only interactive Phone OTP sends execute synchronously with tight timeouts and Redis rate limits.)*

---

## 2. Event Notification Matrix

| Event | Customer (WhatsApp) | Customer (Email, if provided) | Vendor / Internal |
| :--- | :---: | :---: | :--- |
| **Login / Checkout Phone OTP** | ✓ (Auth template, primary) | — | *(SMS fallback after 30s)* |
| **Order Confirmed (`PAID`)** | ✓ (Summary + Order # + Invoice link) | ✓ (+ GST Invoice PDF) | Vendor: New sub-order alert |
| **Late Payment Auto-Refund** | ✓ (Out-of-stock refund notice) | ✓ | Finance: Alert in `/admin/finance` |
| **Order Shipped (`IN_TRANSIT`)** | ✓ (Courier + Tracking URL) | ✓ | — |
| **Out for Delivery** | ✓ | — | — |
| **Delivered** | ✓ (+ 48h claim link & review link) | ✓ | — |
| **NDR (Failed Delivery Attempt)** | ✓ (Confirm address/reattempt) | — | Support: NDR queue alert |
| **Refund / Credit Note Issued** | ✓ (+ Credit Note link) | ✓ (+ Credit Note PDF) | — |
| **Wallet Credit Issued** | ✓ | ✓ | — |
| **Back-in-Stock (`product_waitlists`)** | ✓ (Opt-in) | ✓ | — |
| **Consumption Reorder Nudge** | ✓ (e.g., Day 28 after 500ml ghee, opt-in) | — | — |
| **Batch `<30d` Expiry / FSSAI Expiry** | — | — | Vendor + Admin alert |

---

## 3. Database Schema (PostgreSQL / Supabase)

```sql
CREATE TABLE notification_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel           TEXT NOT NULL CHECK (channel IN ('EMAIL', 'WHATSAPP', 'SMS')),
  template_key      VARCHAR(80) NOT NULL,
  recipient         VARCHAR(255) NOT NULL, -- email or phone_e164
  reference_type    VARCHAR(40) NULL,      -- 'ORDER', 'SHIPMENT', 'CLAIM', 'WAITLIST', 'OTP'
  reference_id      UUID NULL,
  provider_msg_id   VARCHAR(150) NULL,
  status            TEXT NOT NULL DEFAULT 'QUEUED'
                      CHECK (status IN ('QUEUED', 'SENT', 'DELIVERED', 'FAILED')),
  error_message     TEXT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notification_logs_ref ON notification_logs(reference_type, reference_id);
```

- **Opt-Out Respect (DPDP Act):** Honor `users.marketing_opt_in = FALSE` for reorder nudges and seasonal broadcasts while still delivering strictly transactional order/shipping/OTP updates.
