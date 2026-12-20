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

## 3. Checkout Quote & Weight Calculation (`POST /api/shipping/quote`)

1. Group cart items into logical shipments: one per `HUB_CONSOLIDATED` group, one per `VENDOR_DIRECT` vendor, and one for `LOCAL_FRESH`.
2. **PIN Serviceability:**
   - `LOCAL_FRESH`: validate against `serviceable_pincodes`. If unsupported, block checkout and prompt removal or address change.
   - Pan-India items: check Shiprocket serviceability API (cached in Upstash Redis for 6–24h per `pickup_pin:delivery_pin`).
3. **Billable Weight:** Use the higher of dead weight vs. volumetric weight:
   - $\text{Volumetric Weight (kg)} = \frac{L \times W \times H\ (\text{cm})}{5000}$
   - Integer grams formula: `Math.max(deadWeightGrams, Math.ceil((L * W * H / 5000) * 1000))`
4. **Customer Shipping Fee & GST:** Apply flat-rate or free-shipping threshold (e.g., free above ₹999) for the customer while persisting actual courier quote on `shipments.shipping_cost_paise` and calculating GST on shipping per Module 11's composite supply rule.
5. **Perishable & Weekend Dispatch Cutoffs:** Respect `dispatch_cutoff_ist` and `no_dispatch_weekdays` (e.g., avoid Friday-evening pan-India dispatches for preservative-free homemade pickles so packages don't sit in hot courier hubs over Sunday) and display accurate estimated dispatch/delivery dates in IST (`Asia/Kolkata`).

---

## 4. Dispatch, Webhooks & Exception Queues

- **Booking (`POST /api/shipments/book`):** Calls Shiprocket to create order, assign courier/AWB, schedule pickup, and return label + invoice PDFs. Always keep `MANUAL` provider fallback if courier APIs are down.
- **Tracking Webhook (`POST /api/webhooks/shiprocket`):** Verifies `SHIPROCKET_WEBHOOK_TOKEN`, deduplicates via `webhook_events`, inserts `shipment_events`, updates `shipments.status`, rolls up to `vendor_orders.fulfillment_status` and parent `orders.fulfillment_status`, sets `settlement_eligible_at = NOW() + INTERVAL '48 hours'` on `DELIVERED`, and enqueues WhatsApp alerts on `IN_TRANSIT`, `OUT_FOR_DELIVERY`, and `DELIVERED`.
- **NDR Queue:** Non-Delivery Reports surface immediately in `/(admin)/admin/shipping` so Support can contact the buyer on WhatsApp and trigger a **Reattempt** or **RTO** via API.
- **RTO Handling:** Domestic `RTO_DELIVERED` flags packages for physical inspection; never auto-restock food. **International shipments never RTO**—configure courier instructions to abandon/destroy on unresolvable NDR (Module 17).
- **Weekly International Export Batches:** See [Module 17](17-international-weekly-shipping.md) for rolling weekly cutoffs (`export_dispatch_batches`), `shipping_zone_rates`, Commercial Invoices, and bulk ShiprocketX/DHL/FedEx manifesting.
- **Pickup Delay Alerts:** Daily Inngest cron (`cron.pickup_delay_alerts`, 10:00 IST) flags any domestic shipment stuck in `READY_FOR_PICKUP` > 24 hours in Admin's Shipping Console.
