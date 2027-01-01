# Module 05: Cart, Checkout & Razorpay Payments

## 1. Payment Policy & Server-Side Cart Persistence

- **Phase 1–2 Policy:** **Prepaid-Only** via Razorpay (UPI, Cards, Netbanking, Wallets, Razorpay International) + First Rain Wallet store credit. Glass-jar food COD in India suffers 25–40% RTO rates and cannot be safely restocked; defer any partial-COD token experiment to Phase 3 for vetted repeat customers only.
- **Server-Side Cart (`carts`):** Persist active carts in Supabase PostgreSQL (merged on sign-in) rather than `localStorage` alone so shoppers keep their cart across devices (Instagram browser → mobile Chrome), enabling WhatsApp abandoned-cart reminders and Phase 2 *"Add to Pending Weekly Box"*:

```sql
CREATE TABLE carts (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  UUID UNIQUE NULL REFERENCES users(id) ON DELETE CASCADE,
  guest_token              VARCHAR(80) UNIQUE NULL,
  destination_country_code VARCHAR(2) NOT NULL DEFAULT 'IN',
  pincode                  VARCHAR(10) NULL,
  coupon_code              VARCHAR(50) NULL,
  items_json               JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ variant_id, quantity }]
  abandoned_notified_at    TIMESTAMPTZ NULL,
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_cart_owner CHECK (user_id IS NOT NULL OR guest_token IS NOT NULL)
);
```

---

## 2. Server-Side Checkout Flow (Tamper-Proof)

1. **Cart Re-Validation:** Before creating any order, `POST /api/checkout/create-order` fetches live prices, GST rates (or `0%` zero-rated LUT GST when `destination_country_code != 'IN'`), active promotions, vendor active status (`vendors.status = 'ACTIVE'`), PIN/country serviceability (blocking items where `is_export_eligible = FALSE` or country is in `restricted_country_codes`), and FEFO batch availability (`min_shippable_days` domestic vs. `min_shippable_days_intl` export) from Supabase PostgreSQL. Never trust totals sent from the browser. If prices or stock drifted while the tab sat open, return a structured diff (`409 CART_CHANGED`) so the UI refreshes cleanly.
2. **Idempotency:** Require an `idempotency_key` (UUID generated per checkout attempt) stored with a `UNIQUE` constraint on `orders.idempotency_key`. Duplicate clicks return the existing `PENDING` order and `razorpay_order_id`.
3. **Atomic Multi-Vendor Order Creation (Single PostgreSQL Transaction):**
   - Resolve virtual `bundles` into component variants and allocate FEFO batches (splitting a single line across multiple batches when the earliest batch has partial stock).
   - Reserve FEFO batch stock atomically in ascending `batch_id` order (Module 04).
   - For domestic made-to-order variants, reject bundles and atomically hold quantity against an `OPEN` harvest window instead of decrementing physical batch inventory. The checkout requires prepaid payment.
   - Validate and atomically increment coupon usage (`promotions` + `promotion_redemptions`) if a promo code is applied.
   - Create one parent **`orders`** row (`payment_status = 'PENDING'`). For international orders (`is_export = TRUE`), attach the next `OPEN` weekly `export_batch_id` for the destination corridor, require explicit `DDU` customs duty consent (until Phase 2/3 DDP is enabled), enforce minimum export cart value from `shipping_zone_rates`, and snapshot `presentment_currency`, `presentment_total_minor`, and `fx_rate_snapshot` while keeping `grand_total_paise` in INR.
   - Group items by `vendor_id` and create **`vendor_orders`** slices (forcing `fulfillment_mode = 'HUB_CONSOLIDATED'` for international orders).
   - Insert **`order_items`** with **immutable snapshots** (`product_title_snapshot`, `variant_label_snapshot`, `sku_snapshot`, `unit_price_paise`, `discount_paise`, `taxable_value_paise`, `hsn_code`, `gst_rate_bps`, `cgst_paise`, `sgst_paise`, `igst_paise`, `vendor_name_snapshot`, optional `bundle_id`). Physical-stock lines snapshot their real batch; made-to-order lines instead snapshot the window, dispatch-by date, and shelf life, leaving batch fields null until harvest.
   - Allocate cart-level coupons **proportionally** across `order_items.discount_paise` (assign any 1-paisa rounding remainder to the largest line item) so partial refunds and vendor clawbacks always balance to the exact paisa.
   - Hold optional First Rain Wallet credit (`ORDER_REDEMPTION`, negative entry in `customer_wallet_entries`) after locking the user's wallet rows (`SELECT ... FOR UPDATE` on `users.id`) to prevent concurrent double-spend of store credit.
4. **100% Wallet-Paid Orders (`grand_total_paise - wallet_used_paise === 0`):**
   - If wallet credit covers 100% of the payable total, skip Razorpay Orders API, commit stock reservations immediately inside the same transaction, mark `orders.payment_status = 'PAID'` and `vendor_orders.payment_status = 'PAID'`, and enqueue `order.post_payment`.
   - Made-to-order checkout is prepaid-only, including wallet-assisted orders; once paid, capacity moves from held to committed and dispatch remains blocked until the vendor records the actual harvested batch.
5. **Razorpay Order Creation Outside the DB Transaction (`amount_due_paise > 0`):**
   - **Never hold a PostgreSQL transaction open during external HTTP calls.** Commit Step 3 first (`orders.payment_status = 'PENDING'`, `razorpay_order_id = NULL`, short <50ms tx), then call Razorpay Orders API outside the DB transaction:
     - Domestic: `amount: amount_due_paise` (paise), `currency: 'INR'`, `receipt: order.order_number`.
     - International (Razorpay International): `amount: presentment_due_minor`, `currency: presentment_currency`, `receipt: order.order_number`.
   - Persist `razorpay_order_id` on `orders` and open Razorpay Checkout modal styled with `#1E3F32` (Deep Forest Green).
   - **Failure & Retry Safety:**
     - If Razorpay returns a deterministic 4xx/5xx error, immediately run a compensating DB transaction releasing stock, coupon redemption, and held wallet credit (`ORDER_REVERSAL`), and mark `orders.payment_status = 'FAILED'`.
     - If a network timeout leaves `payment_status = 'PENDING' AND razorpay_order_id IS NULL`, an idempotent retry with the same `idempotency_key` lazily creates/backfills `razorpay_order_id` (using the same `receipt: order.order_number`) instead of returning `null`.
   - For guest checkouts (`user_id IS NULL`), set an `HttpOnly`, `SameSite=Lax`, HMAC-signed cookie (`frf_guest_order`) scoped strictly to that `order_id` for `/order-success/[id]` status polling.

---

## 3. Webhook Verification, Late-Payment Recovery & Redirect Race

### `POST /api/webhooks/razorpay`
1. Read the raw request body and verify `X-Razorpay-Signature` via HMAC-SHA256 using `RAZORPAY_WEBHOOK_SECRET` with timing-safe comparison (`crypto.timingSafeEqual`). Reject invalid signatures with `401`.
2. Insert `(provider, event_id)` into `webhook_events` (`ON CONFLICT DO NOTHING RETURNING id`). If duplicate, return `200 OK` immediately (idempotent).
3. On `payment.captured` / `order.paid`:
   - Lock the parent order row (`SELECT ... FROM orders WHERE razorpay_order_id = $1 FOR UPDATE`).
   - **Mandatory Amount & Currency Assertion:** Verify `payload.payment.entity.amount === expectedDueMinor` (`amount_due_paise` for INR, `presentment_due_minor` for export) AND `payload.payment.entity.currency === order.presentment_currency`. If mismatched, reject settlement, flag `PAID_REFUND_REQUIRED`, and alert Finance immediately.
   - **Normal Path (`payment_status = 'PENDING'`):** In one transaction, flip `orders.payment_status = 'PAID'` and all `vendor_orders.payment_status = 'PAID'` (setting `fulfillment_status = 'BATCHED_FOR_EXPORT'` when `is_export = TRUE`), commit `inventory_reservations` (`reserved` → `on_hand` deduction), record `razorpay_payment_id` and payment method (`UPI`, `CARD`, `NETBANKING`, `INTL_CARD`), and enqueue `order.post_payment` (GST or LUT Export PDF invoice, Resend + WhatsApp confirmation, vendor alerts).
   - **Late-Payment Edge Case (`payment_status = 'EXPIRED'`):** Sometimes a shopper approves UPI at minute 16—right after the 15-min reservation sweep expired the order.
     - Attempt to **re-reserve & immediately commit FEFO stock** (and re-debit wallet if `wallet_used_paise > 0` and user still has balance) inside the webhook transaction. If a limited-use coupon reached its cap between minute 15 and 16, do **not** fail captured funds—honor the order and log `PROMO_OVERAGE_ABSORBED` in `audit_logs`.
     - If all stock (and wallet, if used) succeeds → revive order to `PAID` and enqueue `order.post_payment`.
     - If stock is gone → set `orders.payment_status = 'PAID_REFUND_REQUIRED'`, trigger an automatic Razorpay refund via `refunds` (or alert Finance immediately), and notify the customer via WhatsApp/email—never silently keep money or oversell stock.
     - For made-to-order lines, late capture similarly rechecks and reserves an open harvest window; if no capacity remains, flag the captured payment for refund rather than exceeding the window.
4. On `payment.failed`: log event and allow retry within the 15-min reservation window.
5. On `refund.processed` / `refund.failed`: update the matching `refunds` row status, update `orders.refunded_total_paise` and `payment_status` (`PARTIALLY_REFUNDED` / `REFUNDED`), and alert Finance if `refund.failed`.
6. On **Chargebacks / Disputes** (`payment.dispute.created`, `payment.dispute.won`, `payment.dispute.lost`):
   - `created`: set `orders.has_active_dispute = TRUE`, immediately pause unsettled vendor payouts for that order (`DISPUTE_HOLD`), and alert Finance in `/admin/finance` with AWB/POD tracking links to contest within Razorpay's 3–5 day window.
   - `won`: clear `has_active_dispute = FALSE` and resume normal settlement.
   - `lost`: mark dispute loss in Finance and post appropriate ledger adjustment/clawback.

### Handling the Browser Redirect Race
The browser frequently lands on `/order-success/[id]` before the webhook finishes committing.
- Never let the redirect mutate payment status.
- `/order-success/[id]` polls `GET /api/orders/[id]/status` (authorized via logged-in session `user_id` or the signed `HttpOnly` `frf_guest_order` cookie, returning **only** non-PII fields: `payment_status`, `order_number`, `fulfillment_status`, `export_batch_code`) every 1.5s (up to 20s) showing *"Confirming your payment with Razorpay…"* until `payment_status === 'PAID'`.

---

## 4. Nightly Reconciliation Job

A daily Inngest cron (`cron.reconcile_razorpay`, 02:00 IST) fetches captured payments from Razorpay for the previous 24 hours and compares them against `orders` in Supabase PostgreSQL:
- Flags any captured payment whose order is still `PENDING`, `EXPIRED`, or `PAID_REFUND_REQUIRED` (missed webhook or late payment).
- Surfaces mismatches in `/(admin)/admin/finance` for one-click recovery or refund.

---

## 5. Direct Manual UPI & Dynamic UPI QR Codes

When `RAZORPAY_KEY_SECRET` is not configured (or when staff generate custom-amount payment QR cards from `/admin/payments` or `/admin/settings`), First Rain Farms generates dynamic UPI QR codes and deep links (`buildUpiDeepLink` in `src/lib/settings/payment-links.ts`) using the store's configurable UPI ID persisted in `storefront_settings` (`manual_payment_and_support`).

### UPI Deep-Link / QR URI Parameters (`upi://pay?...`)

- **`pa`**: Your UPI ID / VPA (required, validated against `UPI_ID_REGEX`, e.g., `firstrainfarms@okhdfcbank`).
- **`pn`**: Payee or business name (URL-encoded with `%20`, e.g., `First%20Rain%20Farms`).
- **`am`**: Exact transaction amount in INR formatted from integer paise (`1299.00`, locks the amount on most UPI apps; omitted for open-amount QRs; standard UPI cap ₹1,00,000).
- **`cu`**: Currency code (`INR`).
- **`tn`**: Optional transaction note or order ID (URL-encoded, max 50 chars — e.g., `First%20Rain%20Farms%20FRF-2026-000104` on `/order-success/[id]`, or custom reference in the Admin QR generator).

### Operational Notes & Webhooks

- **No Automatic Callback Webhooks on Raw UPI Links:** Direct `upi://pay?...` transfers occur strictly between the buyer's bank and the store's bank over NPCI rails without notifying our server. Orders placed in direct UPI mode hold FEFO stock for **24 hours**, let shoppers tap **I Have Paid** (or **Reset to Pay** while pending) via `POST /api/orders/[id]/manual-payment`, and require staff (`payments:verify`) to verify funds in their UPI app and click **Confirm Paid** in `/admin/orders/[id]`.
- **No Unsigned Mobile Browser Deep Links:** PhonePe, GPay, and Paytm block unsigned browser-launched `upi://` / `phonepe://` / `gpay://` links as a security risk under NPCI anti-fraud rules. Direct Manual UPI therefore leads with 1-tap **Copy UPI ID** + **Copy ₹Amount** alongside the scannable QR code and **Save QR Image**. Use Razorpay (Section 6) for NPCI-signed 1-tap UPI app intent checkout.
- **Automatic Webhooks via Razorpay:** Setting `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` enables Razorpay in `/admin/settings` and `/checkout` with HMAC-verified `POST /api/webhooks/razorpay` auto-confirmation.
- **No `tr` / `mc` Params on Direct VPAs:** `tr` and `mc` are intentionally omitted from direct `upi://pay` links so both personal and merchant UPI IDs scan reliably across GPay, PhonePe, Paytm, and BHIM.
- **References:** [DaySchedule UPI QR Generator](https://dayschedule.com/tools/upi-qr-generator) · [Sycago UPI QR Code Generator](https://sycago.com/tools/upi-qr-code-generator/)

---

## 6. Razorpay Setup, Webhooks & Test Credentials

### Environment Variables
Configure these in `.env.local` (for local testing with `rzp_test_...`) and **Vercel → Environment Variables** (use `rzp_live_...` for production):
- `NEXT_PUBLIC_RAZORPAY_KEY_ID` — Razorpay Key ID (`rzp_test_...` or `rzp_live_...`)
- `RAZORPAY_KEY_SECRET` — Server-side Key Secret (never exposed to browser code)
- `RAZORPAY_WEBHOOK_SECRET` — Shared secret configured on the Razorpay webhook

### Razorpay Webhook Configuration
- **Webhook URL:** `https://firstrainfarms.com/api/webhooks/razorpay`
- **Active Events (6):**
  - `payment.captured`
  - `refund.processed`
  - `refund.failed`
  - `payment.dispute.created`
  - `payment.dispute.won`
  - `payment.dispute.lost`

### Razorpay Test Mode Credentials (Sandbox Only)
Use these dummy instruments when testing checkout in Razorpay **Test Mode** (`rzp_test_...`):
- **Test Card:** `4100 2800 0000 1007` · **CVV:** `123` · **Expiry:** `12/26`
- **Test UPI:** `test@razorpay`
