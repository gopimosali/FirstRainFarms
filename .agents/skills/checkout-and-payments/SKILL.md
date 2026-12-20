---
name: checkout-and-payments
description: Build prepaid-only tamper-proof multi-vendor checkout (domestic INR & weekly international multi-currency via Razorpay International), FEFO atomic batch reservations (with multi-batch splits & bundle expansion), 100% wallet orders, HMAC-verified idempotent webhooks with late-payment recovery, proportional coupon allocation, and reconciliation.
---

# Skill: Checkout, Inventory Reservations & Razorpay Payments

## When to Use
Use when implementing cart validation, checkout order creation, Razorpay integration, webhooks, wallet redemptions, or refunds.

## Rules
1. **Zero Client Trust & Prepaid-Only Policy:**
   - Re-fetch all prices, GST rates (or `0%` zero-rated LUT GST for international exports), active promos, vendor active + FSSAI validity (`fssai_expires_at >= CURRENT_DATE`), country food eligibility (`is_export_eligible`, `restricted_country_codes`), and shipping quotes from Supabase PostgreSQL. Return `409 CART_CHANGED` with diffs if anything drifted.
   - Enforce Prepaid-Only (Razorpay UPI/Cards/Netbanking/International + First Rain Wallet) at launch to prevent glass-jar COD RTO losses.
2. **Idempotency:** Require `idempotency_key` on `POST /api/checkout/create-order` (`UNIQUE` index on `orders`).
3. **Atomic FEFO Reservation & Multi-Batch Splits:**
   - Pick active batches ordered by `expiry_date ASC` respecting `min_shippable_days` (domestic) or `min_shippable_days_intl` (60–90d for weekly international exports).
   - If a cart quantity spans multiple batches, split into separate `order_items` rows per `batch_id` so every unit keeps exact `batch_code_snapshot` and `harvest_date_snapshot`.
   - Lock/update batches in ascending `batch_id` order to prevent deadlocks:
     `UPDATE product_batches SET reserved = reserved + $1 WHERE id = $2 AND status = 'ACTIVE' AND (on_hand - reserved) >= $1 RETURNING id`.
   - Verify 1 row returned. Insert `inventory_reservations` (`expires_at = NOW() + INTERVAL '15 minutes'`) and `inventory_movements` (`RESERVE`).
   - Expand `bundles` into component `order_items` rows and reserve all component variants atomically in the same transaction.
4. **Wallet Holds, Balance Rule & 100%-Wallet Orders:**
   - Compute wallet balance as `COALESCE(SUM(amount_paise), 0)` across **ALL** rows (never filter `expires_at` inside `SUM`; expire promotional credits only via FIFO `-EXPIRY` debit rows; never expire `CLAIM_CREDIT`).
   - Lock `users.id` (`FOR UPDATE`) before deducting First Rain Wallet credit (`ORDER_REDEMPTION`) to prevent concurrent double-spend.
   - If `wallet_used_paise === grand_total_paise`, skip Razorpay, commit stock immediately, mark `PAID`, and enqueue `order.post_payment`.
   - When `cron.release_reservations` expires an unpaid order (`FOR UPDATE SKIP LOCKED`, `LIMIT 50`), always post `+wallet_used_paise` (`ORDER_REVERSAL`) and release `promotion_redemptions`.
5. **Outside-TX Razorpay Creation & Immutable Snapshots:**
   - **Never hold a PostgreSQL transaction open across Razorpay HTTP calls:** commit the short `PENDING` order tx (`razorpay_order_id = NULL`) first, call Razorpay outside the DB tx, compensate immediately on hard 4xx/5xx error, and lazily backfill `razorpay_order_id` on idempotent retry.
   - Freeze all item metadata, HSN, GST bps, `cgst_paise`/`sgst_paise`/`igst_paise`, batch code, and harvest date on `order_items`.
   - Distribute cart-level coupons proportionally across `order_items.discount_paise` (assign any 1-paisa rounding remainder to the largest line item).
6. **Webhooks, Refunds Waterfall & Chargeback Disputes:**
   - Verify `X-Razorpay-Signature` with timing-safe HMAC-SHA256 on raw body, deduplicate via `webhook_events (provider, event_id)` (`ON CONFLICT DO NOTHING`), and **assert exact `payment.amount === expectedDueMinor` and `payment.currency === order.presentment_currency`** before marking `PAID`.
   - Commit `PAID` and convert `reserved` → `on_hand` deduction in one transaction.
   - If `payment.captured` arrives after the order was already marked `EXPIRED`, attempt atomic FEFO stock re-reservation + commit (logging `PROMO_OVERAGE_ABSORBED` rather than rejecting captured money if a promo cap filled); if stock is gone, set `payment_status = 'PAID_REFUND_REQUIRED'` and auto-refund / alert Finance.
   - Track every refund in `refunds` (`idempotency_key` + `razorpay_refund_id`, `refund_fx_variance_paise`) using a deterministic **Refund Waterfall** (captured Razorpay balance first, wallet credit remainder second); update status via `refund.processed` / `refund.failed`.
   - Handle `payment.dispute.created` / `won` / `lost` by setting `orders.has_active_dispute = TRUE` and freezing unsettled vendor payouts (`DISPUTE_HOLD`).
   - `/order-success/[id]` must poll `/api/orders/[id]/status` (via session owner or `HttpOnly` signed `frf_guest_order` cookie, returning non-PII fields only); never mutate order status on browser redirect.
7. **International Multi-Currency Checkout:**
   - For `is_export = TRUE`, attach the next `OPEN` `export_batch_id`, enforce `shipping_zone_rates.min_order_paise`, require explicit `DDU` duty acknowledgement (until DDP is enabled), create the Razorpay International order in `presentment_currency`, and snapshot `presentment_currency`/`presentment_total_minor`/`fx_rate_snapshot` while keeping all internal ledgers in INR paise. Set `fulfillment_status = 'BATCHED_FOR_EXPORT'` upon payment commit.
