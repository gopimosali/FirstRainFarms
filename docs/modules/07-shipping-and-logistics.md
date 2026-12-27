# Module 07: Shipping & Logistics Module

## 1. Hybrid Fulfillment Models

Controlled per vendor (`vendors.fulfillment_mode`) and per variant (`shipping_profiles`):

| Mode | Pickup Origin | Best Fit |
| :--- | :--- | :--- |
| **`VENDOR_DIRECT`** | Village / farm pickup address | Dry, shelf-stable spices, millets, honey |
| **`HUB_CONSOLIDATED`** | First Rain Farms central warehouse | Glass jars (ghee, pickles, cold-pressed oils) requiring foam/bubble protection & unified brand inserts; **mandatory for all weekly international export orders (Module 17)** |
| **`LOCAL_DELIVERY`** | Local hub / partner rider | Fresh produce & short-shelf-life village foods within approved PIN zones & time slots |

---

## 2. Database Schema (PostgreSQL / Supabase)

```sql
CREATE TABLE shipping_profiles (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                   VARCHAR(40) UNIQUE NOT NULL, -- 'PAN_INDIA_DRY', 'GLASS_FRAGILE', 'LOCAL_FRESH'
  name                   VARCHAR(100) NOT NULL,
  requires_local         BOOLEAN NOT NULL DEFAULT FALSE,
  base_fee_paise         INTEGER NOT NULL DEFAULT 0,
  free_above_paise       INTEGER NULL,
  dispatch_cutoff_ist    SMALLINT NULL,               -- e.g. 14 = 2:00 PM IST same-day cutoff
  no_dispatch_weekdays   JSONB NOT NULL DEFAULT '[]'::jsonb -- e.g. [5, 6] to avoid weekend transit spoilage
);

CREATE TABLE serviceable_pincodes (
  pincode         VARCHAR(10) PRIMARY KEY,
  city            VARCHAR(100) NOT NULL,
  state           VARCHAR(100) NOT NULL,
  local_fresh_ok  BOOLEAN NOT NULL DEFAULT FALSE,
  dispatch_mode   TEXT NOT NULL DEFAULT 'MANUAL'
                    CHECK (dispatch_mode IN ('MANUAL', 'SHIPROCKET')),
  origin_pincode  VARCHAR(10) NULL,
  origin_lat      DOUBLE PRECISION NULL,
  origin_lng      DOUBLE PRECISION NULL,
  delivery_slots  JSONB NULL -- e.g. ["07:00-10:00", "17:00-20:00"]
);

CREATE TABLE shipments (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id             UUID NOT NULL REFERENCES orders(id),
  vendor_order_id      UUID NULL REFERENCES vendor_orders(id), -- NULL when consolidated across vendors at Hub
  export_batch_id      UUID NULL REFERENCES export_dispatch_batches(id), -- Set for weekly international export shipments
  is_international     BOOLEAN NOT NULL DEFAULT FALSE,
  origin_type          TEXT NOT NULL CHECK (origin_type IN ('VENDOR', 'HUB')),
  provider             TEXT NOT NULL CHECK (provider IN (
                         'SHIPROCKET', 'SHIPROCKETX', 'DELHIVERY',
                         'DHL', 'FEDEX', 'ARAMEX', 'INDIA_POST_EMS', 'LOCAL_RIDER', 'MANUAL'
                       )),
  provider_shipment_id VARCHAR(100) NULL,
  awb_code             VARCHAR(100) NULL,
  courier_name         VARCHAR(100) NULL,
  status               TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN (
                         'PENDING', 'MANIFESTED', 'READY_FOR_PICKUP',
                         'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED',
                         'NDR', 'RTO_IN_TRANSIT', 'RTO_DELIVERED', 'CANCELLED'
                       )),
  dead_weight_grams        INTEGER NOT NULL,
  length_cm                SMALLINT NOT NULL,
  width_cm                 SMALLINT NOT NULL,
  height_cm                SMALLINT NOT NULL,
  billed_weight_grams      INTEGER NULL,            -- Actual weight billed by courier post-pickup
  shipping_cost_paise      INTEGER NOT NULL DEFAULT 0, -- Actual courier cost for margin reporting
  weight_discrepancy_paise INTEGER NOT NULL DEFAULT 0, -- Post-dispatch courier weight surcharge (for disputes)
  label_url                TEXT NULL,
  tracking_url         TEXT NULL,
  is_replacement       BOOLEAN NOT NULL DEFAULT FALSE,
  manifested_at        TIMESTAMPTZ NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_shipments_order ON shipments(order_id);
CREATE INDEX idx_shipments_awb ON shipments(awb_code) WHERE awb_code IS NOT NULL;

CREATE TABLE shipment_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  status      VARCHAR(50) NOT NULL,
  location    VARCHAR(150) NULL,
  raw_payload JSONB NULL, -- Pruned after 90 days for Supabase storage hygiene
  occurred_at TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_shipment_events_shipment ON shipment_events(shipment_id, occurred_at DESC);
```

---

## 3. Domestic Distance-Slab Shipping, Origin Precedence & Weight Calculation (`POST /api/shipping/quote` & `checkout/engine.ts`)

Both `POST /api/shipping/quote` and `createPrepaidOrder` (`src/lib/checkout/engine.ts`) share the exact same pure calculator (`calculateDomesticDistanceShipping` + `resolveDomesticOrigin` in `src/lib/shipping/domestic-rates.ts`) so storefront quotes and server-verified order totals never drift.

1. **Strict Backend PIN Blocking (Unlisted PINs Blocked):**
   - Every domestic checkout PIN is validated server-side against `serviceable_pincodes` (inside `db.transaction` on `POST /api/checkout/create-order`). Unlisted PIN codes are strictly blocked (`422 PINCODE_NOT_SERVICEABLE`).
   - Products on `LOCAL_FRESH` profiles additionally require `serviceable_pincodes.local_fresh_ok = TRUE` (`422 LOCAL_FRESH_NOT_SERVICEABLE`).
2. **Deterministic Origin Resolution (km-only, zero miles):**
   Configured in `/admin/shipping` → **Distance Slabs & Rates (km)** (`storefront_settings.key = 'domestic_shipping_rules'`):
   1. **Pinned Zone Origin (`ZONE`):** If `serviceable_pincodes` has saved `origin_lat`/`origin_lng` (or `origin_pincode`), distance is measured from that pinned map point.
   2. **Auto-Origin from Vendor's `pickupPincode` (`VENDOR`):** When a PIN has no pinned zone origin (`origin_lat IS NULL`) and `vendor_origin_scope` applies (`MANUAL_ONLY` default for Farmer/Rider zones, `ALL` for both Manual & Shiprocket, or `OFF`):
      - Distance is measured from the active product vendor's `vendors.pickup_pincode` (editable on `/admin/vendors/create` and `/admin/vendors/[id]`).
      - Multi-vendor carts (including expanded virtual bundle components) deterministically select the **farthest** vendor origin from the destination so cross-district shipping is never undercharged.
      - For overlapping multi-village delivery zones, use **Reset to Auto Origin** in `/admin/shipping` → **Active Serviceable PINs** (`clear_origin: true`) so every order dynamically measures from that product's village farm.
   3. **Default Origin Hub (`DEFAULT_HUB`):** Fallback (`default_origin_pincode`, `default_origin_lat`, `default_origin_lng`) whenever no zone or valid vendor origin applies.
   - Estimated road distance: `round(haversine_km(origin, destination) × road_distance_factor, 1)` (default `1.25×`).
3. **Mode-Specific Distance Slabs & Free-Delivery Thresholds (Integer Paise):**
   - Each serviceable PIN is assigned `dispatch_mode = 'MANUAL'` (Farmer / Local Rider) or `'SHIPROCKET'` (Courier), matching `manual_slabs` or `shiprocket_slabs` in exact integer paise (validated non-overlapping, open-ended final slab).
   - Orders at or above the matched slab's `free_above_paise` (or with a `FREE_SHIPPING` coupon) receive ₹0 shipping; shipping GST follows Module 11's composite supply rule.
   - Order creation snapshots `shipping_dispatch_mode`, `shipping_carrier_label`, `shipping_distance_km`, `shipping_slab_label`, `shipping_origin_source`, and `shipping_origin_pincode` onto `orders.attribution_json`.
4. **PDP PIN Check (`GET /api/shipping/pincode?pincode=...&product_id=...`):**
   - Product pages pass `product_id` so the server resolves that approved product's active vendor `pickup_pincode` directly from PostgreSQL (never trusting client-supplied origin coordinates) and displays exact km & dispatch mode. Generic PIN checks without `product_id` omit distance when vendor auto-origin is active rather than showing a misleading hub distance.
5. **Billable Weight:** Use the higher of dead weight vs. volumetric weight:
   - $\text{Volumetric Weight (kg)} = \frac{L \times W \times H\ (\text{cm})}{5000}$
   - Integer grams formula: `Math.max(deadWeightGrams, Math.ceil((L * W * H / 5000) * 1000))`
6. **Perishable & Weekend Dispatch Cutoffs:** Respect `dispatch_cutoff_ist` and `no_dispatch_weekdays` (e.g., avoid Friday-evening pan-India dispatches for preservative-free homemade pickles so packages don't sit in hot courier hubs over Sunday) and display accurate estimated dispatch/delivery dates in IST (`Asia/Kolkata`).

---

## 4. Dispatch, Webhooks & Exception Queues

- **Manual Local Rider vs. Courier Dispatch (`/admin/orders/[id]` → `POST /api/admin/orders/dispatch`):** Supports **Local Rider / Farmer Direct** (`LOCAL_RIDER`, optional rider name/phone, auto-generated local reference — no AWB required) alongside standard courier + AWB dispatch (with courier auto-tracking links) and Shiprocket booking fallback.

- **Booking (`POST /api/shipments/book`):** Calls Shiprocket to create order, assign courier/AWB, schedule pickup, and return label + invoice PDFs. Always keep `MANUAL` provider fallback if courier APIs are down.
- **Tracking Webhook (`POST /api/webhooks/shiprocket`):** Verifies `SHIPROCKET_WEBHOOK_TOKEN`, deduplicates via `webhook_events`, inserts `shipment_events`, updates `shipments.status`, rolls up to `vendor_orders.fulfillment_status` and parent `orders.fulfillment_status`, sets `settlement_eligible_at = NOW() + INTERVAL '48 hours'` on `DELIVERED`, and enqueues WhatsApp alerts on `IN_TRANSIT`, `OUT_FOR_DELIVERY`, and `DELIVERED`.
- **NDR Queue:** Non-Delivery Reports surface immediately in `/(admin)/admin/shipping` so Support can contact the buyer on WhatsApp and trigger a **Reattempt** or **RTO** via API.
- **RTO Handling:** Domestic `RTO_DELIVERED` flags packages for physical inspection; never auto-restock food. **International shipments never RTO**—configure courier instructions to abandon/destroy on unresolvable NDR (Module 17).
- **Weekly International Export Batches:** See [Module 17](17-international-weekly-shipping.md) for rolling weekly cutoffs (`export_dispatch_batches`), `shipping_zone_rates`, Commercial Invoices, and bulk ShiprocketX/DHL/FedEx manifesting.
- **Pickup Delay Alerts:** Daily Inngest cron (`cron.pickup_delay_alerts`, 10:00 IST) flags any domestic shipment stuck in `READY_FOR_PICKUP` > 24 hours in Admin's Shipping Console.
