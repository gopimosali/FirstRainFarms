---
name: shipping-and-fulfillment
description: Implement hybrid multi-vendor fulfillment (VENDOR_DIRECT, HUB_CONSOLIDATED, LOCAL_DELIVERY), weekly consolidated international export batches (ShiprocketX/DHL/FedEx), PIN & country serviceability, volumetric weight calculation, perishable dispatch cutoffs, tracking webhooks, and NDR/RTO workflows.
---

# Skill: Shipping & Hybrid Fulfillment

## When to Use
Use when building PIN code checks, shipping quotes, courier booking (`POST /api/shipments/book`), label generation, Shiprocket webhooks, or NDR/RTO screens.

## Rules
1. **Separate `shipments` from `vendor_orders`:** One vendor order can have multiple shipments (partial dispatch or `is_replacement = TRUE` breakage reshipment).
2. **Shipment Grouping:**
   - `HUB_CONSOLIDATED` items → 1 hub shipment.
   - `VENDOR_DIRECT` items → 1 shipment per vendor.
   - `LOCAL_FRESH` items → local delivery slot group (blocked if PIN not in `serviceable_pincodes`).
3. **Billable Weight, Export Dunnage & Perishable Cutoffs:**
   - Compute `Math.max(deadWeightGrams, Math.ceil((L * W * H / 5000) * 1000))`, applying a configurable **15–20% outer-carton dunnage multiplier** (or standard export box presets) for international consolidated cartons.
   - Record post-pickup `shipments.billed_weight_grams` and `weight_discrepancy_paise` for courier margin auditing.
   - Respect `shipping_profiles.dispatch_cutoff_ist` and `no_dispatch_weekdays` (in `Asia/Kolkata`) so preservative-free homemade foods are not dispatched into weekend courier delays.
4. **Caching & Fallback:** Cache Shiprocket PIN serviceability in Upstash Redis (6–24h). Always support `provider = 'MANUAL'` so ops can enter AWBs or local rider details if an external API fails.
5. **Tracking & Post-Delivery Trigger:** Deduplicate Shiprocket webhooks in `webhook_events`, log every event in `shipment_events`, roll up status to `vendor_orders.fulfillment_status` and parent `orders.fulfillment_status`, and on `DELIVERED` set `settlement_eligible_at = NOW() + INTERVAL '48 hours'`.
6. **Food Safety on RTO (Domestic) & No International RTO:** Never auto-restock domestic `RTO_DELIVERED` food items (require explicit `OPS_STAFF` inspection: `RETURN_RESTOCK` vs. `DAMAGED_EXPIRED`). **Never RTO international parcels**—configure courier instructions to abandon/destroy on unresolvable NDR.
7. **Weekly Consolidated International Export Batches:**
   - Route all `destination_country_code != 'IN'` orders through **`HUB_CONSOLIDATED`** only and attach them to the next `OPEN` corridor batch in `export_dispatch_batches` (`fulfillment_status = 'BATCHED_FOR_EXPORT'` until `cutoff_at` locks).
   - Enforce `products.is_export_eligible = TRUE`, `restricted_country_codes`, and `min_shippable_days_intl` (60–90d) at checkout.
   - Generate Commercial Invoices + Packing Lists (8-digit ITC-HS codes) in private R2 and bulk-manifest via ShiprocketX / DHL / FedEx (with FDA Prior Notice for `US_CA`).
