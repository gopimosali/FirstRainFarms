---
name: promotions-and-seasonal
description: Build scheduled seasonal campaigns, non-stackable promotions with atomic usage limits (platform vs. vendor funded), virtual bundles expanded into component order_items with atomic stock reservation, gifting mode, and QR batch traceability pages.
---

# Skill: Promotions, Bundles, Seasonal Campaigns & QR Traceability

## When to Use
Use when building festival campaigns, coupon evaluation, starter/gift bundles, free-shipping progress bars, gifting mode, or `/batch/[batchCode]` pages.

## Rules
1. **Non-Stackable Default:** Reject combining multiple coupons unless `promotions.stackable === true`.
2. **Atomic Coupon Limits:** Increment `promotions.current_uses` conditionally inside the checkout transaction (`WHERE usage_limit_total IS NULL OR current_uses < usage_limit_total`) and insert into `promotion_redemptions` (keyed by `user_id` or `customer_phone_e164` for per-user limits). Reverse on order expiry.
3. **Funding Attribution:** Always record `funded_by` (`PLATFORM` vs. `VENDOR`) so vendor payout ledgers deduct vendor-funded promos (`vendor_orders.vendor_discount_paise`) and ignore platform-funded marketing spend.
4. **Virtual Bundles (Expanded Component Lines):** Resolve `bundle_items` at checkout, atomically reserve every component variant's FEFO batch in one transaction, and expand components into individual `order_items` rows (tagged with `bundle_id`, proportional price allocation) so mixed HSN/GST rates, multi-vendor splits, and batch traceability stay exact. Never sell a bundle if any component is depleted.
5. **Scheduled Drops:** Respect `campaigns.starts_at` / `ends_at` and `products.preorder_opens_at` / `estimated_dispatch_date` in IST (`Asia/Kolkata`).
6. **Gifting Mode:** When `orders.is_gift === true`, omit prices from the printed packing slip PDF and include `gift_message`.
7. **QR Batch Page (`/batch/[batchCode]`):** Public ISR page showing village origin, harvest/packed/expiry dates, producer story, FSSAI number, and optional lab report PDF.
