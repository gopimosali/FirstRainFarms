---
name: testing-and-edge-cases
description: Production-readiness verification checklist and test scenarios covering concurrency race conditions, webhook retries, late payments after expiry, wallet reversals, phone-only auth, weekly international export batches, partial refunds, FSSAI expiry, expired batches, and RBAC isolation.
---

# Skill: Testing & Edge-Case Verification

## When to Use
Run through this checklist before merging any PR touching auth, checkout, inventory, webhooks, shipping, permissions, or finance.

## Mandatory Test Scenarios
1. **Last-Unit Race Condition:** Two concurrent checkout requests for the final unit in a batch → exactly one succeeds, one returns `409 OUT_OF_STOCK`, `reserved` never exceeds `on_hand` (and multi-batch lock ordering prevents deadlocks).
2. **Multi-Batch FEFO Split & Bundle Expansion:** Ordering `qty = 4` across Batch A (`available = 2`) and Batch B (`available = 10`) creates 2 `order_items` rows with distinct `batch_code_snapshot`s; buying a multi-vendor bundle expands into component `order_items` with exact HSN/GST splits.
3. **Duplicate Razorpay Webhooks:** Replaying the same `payment.captured` payload twice → second call returns `200 OK` via `webhook_events` without double-decrementing stock or double-sending notifications.
4. **Late Payment After 15-Min Expiry:** `payment.captured` arrives after `cron.release_reservations` marked the order `EXPIRED` → re-reserves & commits if stock remains, or sets `PAID_REFUND_REQUIRED` and triggers refund + Finance alert if stock is gone.
5. **Wallet Hold Double-Spend & Expiry Reversal:** Two concurrent checkouts trying to spend the same ₹200 wallet balance → only one succeeds (`FOR UPDATE` lock); expiring an unpaid wallet-assisted order posts `+wallet_used_paise` (`ORDER_REVERSAL`) and releases coupon `current_uses`.
6. **100% Wallet Order:** Checkout where `wallet_used_paise === grand_total_paise` skips Razorpay, commits stock atomically, and marks order `PAID`.
7. **Webhook vs. Redirect Race:** Visiting `/order-success/[id]` while `payment_status = 'PENDING'` shows polling state and never flips status client-side.
8. **Multi-Vendor Partial Refund + Odd-Paisa GST + Coupon:** Order with 2 vendors + ₹150 flat coupon → refunding 1 item refunds exact net-of-proportional-discount amount, creates immutable GST Credit Note, ensures `cgst + sgst === gst`, and posts `REFUND_CLAWBACK` only when `fault_party = 'VENDOR'`.
9. **Near-Expiry Batch & Expired FSSAI Exclusion:** Batch expiring in `<= min_shippable_days` is skipped by FEFO; vendor with `fssai_expires_at < CURRENT_DATE` is hidden from storefront/checkout while existing `PAID` sub-orders remain fulfillable/refundable by `OPS_STAFF`.
10. **Phone-Only Customer & RBAC Isolation:** Customer signs up via Phone OTP (`email IS NULL`), completes checkout, and receives invoice link on WhatsApp + `/account/orders/[id]`. Phone OTP cannot elevate to Staff/Vendor. Vendor attempting to access another `vendor_id`'s order gets `403 FORBIDDEN`; removing a permission in `permission_user` blocks on the very next request.
11. **RTO Food Safety:** Marking a domestic shipment `RTO_DELIVERED` does not increment `product_batches.on_hand`.
12. **International Weekly Export Edge Cases:**
    - Product with `is_export_eligible = FALSE` or destination country in `restricted_country_codes` (e.g. ghee/honey to `AU`) is blocked at checkout.
    - Batch expiring in `45` days passes domestic FEFO (`min_shippable_days = 15`) but is skipped for international checkout (`min_shippable_days_intl = 75`).
    - Order placed after Wednesday 23:59 IST cutoff automatically rolls into next week's `OPEN` `export_dispatch_batches` row; paid export orders sit in `BATCHED_FOR_EXPORT` (zero false domestic SLA alerts), record `0%` LUT GST (`EXPORT_INVOICE`), keep INR paise ledger parity with `presentment_currency`, and settle village vendors on `HUB_QC_PASSED`.
