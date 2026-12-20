# Module 05: Cart, Checkout & Razorpay Payments

## 1. Payment Policy (Prepaid-Only Launch)

- **Phase 1–2 Policy:** **Prepaid-Only** via Razorpay (UPI, Cards, Netbanking, Wallets) + First Rain Wallet store credit. Glass-jar food COD in India suffers 25–40% RTO rates and cannot be safely restocked; defer any partial-COD token experiment to Phase 3 for vetted repeat customers only.

---

## 2. Server-Side Checkout Flow (Tamper-Proof)

1. **Cart Re-Validation:** Before creating any order, `POST /api/checkout/create-order` fetches live prices, GST rates, active promotions, vendor active + FSSAI validity (`fssai_expires_at >= CURRENT_DATE`), PIN serviceability, and FEFO batch availability from Supabase PostgreSQL. Never trust totals sent from the browser. If prices or stock drifted while the tab sat open, return a structured diff (`409 CART_CHANGED`) so the UI refreshes cleanly.
2. **Idempotency:** Require an `idempotency_key` (UUID generated per checkout attempt) stored with a `UNIQUE` constraint on `orders.idempotency_key`. Duplicate clicks return the existing `PENDING` order and `razorpay_order_id`.
3. **Atomic Multi-Vendor Order Creation (Single PostgreSQL Transaction):**
   - Resolve virtual `bundles` into component variants and allocate FEFO batches (splitting a single line across multiple batches when the earliest batch has partial stock).
   - Reserve FEFO batch stock atomically in ascending `batch_id` order (Module 04).
   - Validate and atomically increment coupon usage (`promotions` + `promotion_redemptions`) if a promo code is applied.
   - Create one parent **`orders`** row (`payment_status = 'PENDING'`).
   - Group items by `vendor_id` and create **`vendor_orders`** slices.
   - Insert **`order_items`** with **immutable snapshots** (`product_title_snapshot`, `variant_label_snapshot`, `sku_snapshot`, `unit_price_paise`, `discount_paise`, `taxable_value_paise`, `hsn_code`, `gst_rate_bps`, `cgst_paise`, `sgst_paise`, `igst_paise`, `vendor_name_snapshot`, `batch_code_snapshot`, `harvest_date_snapshot`, optional `bundle_id`).
   - Allocate cart-level coupons **proportionally** across `order_items.discount_paise` (assign any 1-paisa rounding remainder to the largest line item) so partial refunds and vendor clawbacks always balance to the exact paisa.
   - Hold optional First Rain Wallet credit (`ORDER_REDEMPTION`, negative entry in `customer_wallet_entries`) after locking the user's wallet rows (`SELECT ... FOR UPDATE` on `users.id`) to prevent concurrent double-spend of store credit.
4. **100% Wallet-Paid Orders (`grand_total_paise - wallet_used_paise === 0`):**
   - If wallet credit covers 100% of the payable total, skip Razorpay Orders API, commit stock reservations immediately inside the same transaction, mark `orders.payment_status = 'PAID'` and `vendor_orders.payment_status = 'PAID'`, and enqueue `order.post_payment`.
5. **Razorpay Order Creation (`amount_due_paise > 0`):**
   - Call Razorpay Orders API (`amount: amount_due_paise` in paise, `currency: 'INR'`, `receipt: order.order_number`) and persist `razorpay_order_id`.
   - Open Razorpay Checkout modal styled with `#1E3F32` (Deep Forest Green).

---

## 3. Webhook Verification, Late-Payment Recovery & Redirect Race

### `POST /api/webhooks/razorpay`
1. Read the raw request body and verify `X-Razorpay-Signature` via HMAC-SHA256 using `RAZORPAY_WEBHOOK_SECRET` with timing-safe comparison (`crypto.timingSafeEqual`). Reject invalid signatures with `401`.
2. Insert `(provider, event_id)` into `webhook_events` (`ON CONFLICT DO NOTHING RETURNING id`). If duplicate, return `200 OK` immediately (idempotent).
3. On `payment.captured` / `order.paid`:
   - Lock the parent order row (`SELECT ... FROM orders WHERE razorpay_order_id = $1 FOR UPDATE`).
   - **Normal Path (`payment_status = 'PENDING'`):** In one transaction, flip `orders.payment_status = 'PAID'` and all `vendor_orders.payment_status = 'PAID'`, commit `inventory_reservations` (`reserved` → `on_hand` deduction), record `razorpay_payment_id` and payment method (`UPI`, `CARD`, `NETBANKING`), and enqueue `order.post_payment` (GST PDF invoice, Resend + WhatsApp confirmation, vendor alerts).
   - **Late-Payment Edge Case (`payment_status = 'EXPIRED'`):** Sometimes a shopper approves UPI at minute 16—right after the 15-min reservation cron expired the order.
     - Attempt to **re-reserve & immediately commit FEFO stock** (and re-debit wallet if `wallet_used_paise > 0` and user still has balance) inside the webhook transaction.
     - If all stock (and wallet, if used) succeeds → revive order to `PAID` and enqueue `order.post_payment`.
     - If stock is gone → set `orders.payment_status = 'PAID_REFUND_REQUIRED'`, trigger an automatic Razorpay refund (or alert Finance immediately), and notify the customer via WhatsApp/email—never silently keep money or oversell stock.
4. On `payment.failed`: log event and allow retry within the 15-min reservation window.

### Handling the Browser Redirect Race
The browser frequently lands on `/order-success/[id]` before the webhook finishes committing.
- Never let the redirect mutate payment status.
- `/order-success/[id]` polls `GET /api/orders/[id]/status` every 1.5s (up to 20s) showing *"Confirming your payment with Razorpay…"* until `payment_status === 'PAID'`.

---

## 4. Nightly Reconciliation Job

A daily cron (`/api/cron/reconcile-razorpay`, 02:00 IST) fetches captured payments from Razorpay for the previous 24 hours and compares them against `orders` in Supabase PostgreSQL:
- Flags any captured payment whose order is still `PENDING`, `EXPIRED`, or `PAID_REFUND_REQUIRED` (missed webhook or late payment).
- Surfaces mismatches in `/(admin)/admin/finance` for one-click recovery or refund.
