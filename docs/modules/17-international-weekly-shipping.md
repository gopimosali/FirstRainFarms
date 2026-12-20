# Module 17: International Weekly Consolidated Export Shipping

## 1. Operating Model: Weekly Export Batches

To serve the NRI diaspora (USA, UK, Canada, UAE, Singapore, EU, Australia) without prohibitive per-jar air freight costs, First Rain Farms operates a **Weekly Consolidated Export Dispatch** model:

1. **Rolling Weekly Cutoff & Dispatch:** Each destination corridor (`US_CA`, `UK_EU`, `UAE_SG`, `AU_NZ`, `ROW`) has an `OPEN` weekly batch (e.g., `INTL-2026-W51`) with a hard **`cutoff_at`** (e.g., **Wednesday 23:59 IST**) and **`scheduled_dispatch_date`** (e.g., **Friday**).
2. **Checkout Transparency:** When a customer selects a non-India (`destination_country_code != 'IN'`) address, checkout attaches the order to the next `OPEN` batch (`cutoff_at > NOW()`) and displays a live countdown: *"Joins Friday's international dispatch — order within 2d 4h."*
3. **Dedicated Fulfillment State (`BATCHED_FOR_EXPORT`):** Paid international orders sit in `fulfillment_status = 'BATCHED_FOR_EXPORT'` until the weekly batch locks. This prevents Admin's domestic 24h SLA dashboard from raising false overdue alerts.
4. **Mandatory Hub Consolidation (`HUB_CONSOLIDATED` Only):** International orders never ship `VENDOR_DIRECT`. All items route through First Rain's central hub for:
   - Export-grade leak-proof repacking (preferring food-grade PET/tin export variants over heavy breakable glass jars where available).
   - Unified customs documentation (**Commercial Invoice + Packing List** with 8-digit Indian **ITC-HS codes**, net/gross weights, and Country of Origin: India).
   - Bulk courier handover via **ShiprocketX** (plugs into existing Shiprocket stack; supports CSB-IV/CSB-V export clearance and FDA Prior Notice helpers) or direct **DHL Express / FedEx / Aramex** once weekly volume exceeds ~30–50 kg.
5. **Cancellation & Phase 2 Add-On Window:**
   - Free cancellation up to 12 hours before `cutoff_at`; non-cancellable once `export_dispatch_batches.status = 'LOCKED'`.
   - **Phase 2 Growth Feature (*"Add to My Pending Weekly Box"*):** While a customer's assigned batch is still `OPEN`, allow adding extra items to the same dispatch paying only incremental weight-slab shipping rather than a second base international fee.

---

## 2. Database Schema (PostgreSQL / Supabase)

```sql
CREATE TABLE export_dispatch_batches (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code              VARCHAR(40) UNIQUE NOT NULL, -- e.g. 'INTL-2026-W51-US'
  corridor                TEXT NOT NULL CHECK (corridor IN ('US_CA', 'UK_EU', 'UAE_SG', 'AU_NZ', 'ROW')),
  cutoff_at               TIMESTAMPTZ NOT NULL,        -- e.g. Wednesday 23:59 IST
  scheduled_dispatch_date DATE NOT NULL,               -- e.g. Friday
  courier_provider        TEXT NOT NULL DEFAULT 'SHIPROCKETX'
                            CHECK (courier_provider IN ('SHIPROCKETX', 'DHL', 'FEDEX', 'ARAMEX', 'INDIA_POST_EMS', 'MANUAL')),
  master_awb              VARCHAR(100) NULL,           -- Optional consolidated master air waybill
  status                  TEXT NOT NULL DEFAULT 'OPEN'
                            CHECK (status IN ('OPEN', 'LOCKED', 'PACKING', 'CUSTOMS_CLEARED', 'IN_TRANSIT', 'COMPLETED')),
  total_orders            INTEGER NOT NULL DEFAULT 0,
  total_billable_grams    INTEGER NOT NULL DEFAULT 0,
  dispatched_at           TIMESTAMPTZ NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_export_batches_open
  ON export_dispatch_batches(corridor, cutoff_at ASC)
  WHERE status = 'OPEN';

CREATE TABLE shipping_zone_rates (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  corridor             TEXT NOT NULL CHECK (corridor IN ('US_CA', 'UK_EU', 'UAE_SG', 'AU_NZ', 'ROW')),
  country_codes_json   JSONB NOT NULL,                 -- e.g. ["US", "CA"]
  min_weight_grams     INTEGER NOT NULL CHECK (min_weight_grams >= 0),
  max_weight_grams     INTEGER NOT NULL CHECK (max_weight_grams > min_weight_grams),
  base_rate_paise      INTEGER NOT NULL CHECK (base_rate_paise >= 0),
  min_order_paise      INTEGER NOT NULL DEFAULT 400000, -- e.g. ₹4,000 (~$48) minimum export cart
  free_above_paise     INTEGER NULL,                    -- Optional free international shipping threshold
  estimated_transit_days VARCHAR(20) NOT NULL DEFAULT '7-12 days',
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## 3. Product Eligibility, Shelf Life & Customs Restrictions

Every product carries explicit export controls on `products` (Module 03):
- **`is_export_eligible` (`BOOLEAN`, default `FALSE`):** Fresh produce and short-shelf-life wet items are excluded from international checkout by default.
- **`restricted_country_codes` (`JSONB`):** Country-specific blocks (e.g., `["AU", "NZ"]` for honey, raw grains, seeds, and dairy/ghee due to strict biosecurity; or `["EU", "GB"]` where dairy import certificates apply).
- **`export_hs_code` (`VARCHAR(20)`):** 8-digit Indian ITC-HS code printed on Commercial Invoices.
- **`min_shippable_days_intl` (`INTEGER`, default `75`):** FEFO batch allocation enforces `expiry_date > CURRENT_DATE + (min_shippable_days_intl * INTERVAL '1 day')` on international orders (vs. `15` days domestic) to cover weekly batch wait + air transit + customs clearance.
- **USA FDA Prior Notice:** Required for food/spices/pickles entering the US; submit ingredient declarations and FDA facility registration via ShiprocketX / DHL Express export APIs when manifesting `US_CA` batches.

---

## 4. Zero-Rated Export GST, Multi-Currency & Duties (DDU vs. DDP)

- **Zero-Rated GST Under LUT:** Exports out of India attract **0% GST** under an annual **LUT (Letter of Undertaking)** filed on the GST portal (`cgst_paise = 0`, `sgst_paise = 0`, `igst_paise = 0`, `shipping_tax_paise = 0`).
  - Issue a sequential **`EXPORT_INVOICE`** (`FRF-EXP/26-27/00001`) endorsed *"SUPPLY MEANT FOR EXPORT UNDER LUT WITHOUT PAYMENT OF INTEGRATED TAX"* along with a **Commercial Invoice & Packing List PDF** stored in private R2.
  - Record `iec_code` (Import Export Code) and `lut_number` on `invoices_and_credit_notes` for GSTR-1 Table 6A reporting.
- **Multi-Currency Checkout, INR Ledger & Refund FX Variance:**
  - Use **Razorpay International** so customers pay in `USD`, `GBP`, `AED`, `CAD`, `AUD`, or `EUR` while Razorpay settles in **INR**.
  - Store `presentment_currency`, `presentment_total_minor` (integer cents/fils), and `fx_rate_snapshot` on `orders`, while keeping all internal ledgers, GST registers, and vendor payouts in integer **INR paise**.
  - On international refunds, record any INR settlement difference caused by exchange-rate drift in `refunds.refund_fx_variance_paise` so Finance reconciliation balances to the paisa.
- **Export Carton Dunnage Multiplier:** Summing raw jar dimensions underestimates final master-carton volumetric weight after bubble/foam insulation. Apply a configurable **15–20% outer-carton dunnage multiplier** (or standard 2 kg / 5 kg / 10 kg export box presets) in `POST /api/shipping/quote` to prevent international courier weight-discrepancy losses.
- **Customs Duties (Incoterms):**
  - **Phase 1 (`DDU` / DAP):** Recipient pays destination import duties/VAT on delivery. Checkout **must require an explicit acknowledgement checkbox** before payment to prevent chargebacks.
  - **Phase 2/3 (`DDP`):** Pre-collect estimated destination duties via ShiprocketX/DHL DDP so parcels clear customs without recipient friction.

---

## 5. Exception Economics: No International RTO, Claims & Farmer Cash Flow

- **No International RTO (Abandon on Undeliverable NDR):** Return air freight + Indian re-import customs (\$40–\$80+) exceeds food order value. Configure courier instructions to **Abandon/Destroy** after failed delivery attempts, and require verified phone + email on all international checkouts.
- **International Breakage Claims:** Never air-ship a single replacement jar (freight > item value). Resolve approved international breakage claims via **partial Razorpay refund**, **First Rain Wallet credit**, or **free inclusion in the customer's next weekly order**.
- **Farmer Payout Timing (`HUB_QC_PASSED`):** Because international transit takes 10–18 days, First Rain Farms acts as Exporter of Record (`PRINCIPAL_INVENTORY`) for export sub-orders and settles village vendors once their stock passes hub intake QC (`HUB_QC_PASSED`), rather than making small farmers wait 3 weeks for overseas delivery.

---

## 6. Core Export Batch APIs & Cron

- `GET /api/shipping/export-batch/next?destination_country_code=US` — Public endpoint returning next `OPEN` weekly batch countdown, minimum cart threshold, and `shipping_zone_rates` slab preview.
- `POST /api/admin/export-batches/[id]/manifest` (`shipping:manage`) — Generates Commercial Invoices + Packing Lists (private R2), books bulk ShiprocketX/DHL AWBs, records `master_awb`, and dispatches WhatsApp/email tracking updates to all buyers in the batch.
- **Inngest Cron (`cron.lock_export_batches`, 00:00 IST daily):** Flips any `OPEN` batch with `cutoff_at <= NOW()` to `LOCKED`, transitions attached `BATCHED_FOR_EXPORT` orders into Admin's `PACKING` queue, and auto-creates the following week's `OPEN` batch.
