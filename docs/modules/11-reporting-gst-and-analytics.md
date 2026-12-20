# Module 11: Reporting, GST Compliance & Analytics

All financial reports query **immutable `order_items` snapshots**, **`invoices_and_credit_notes`**, and **append-only ledgers**—never live product prices. Every report table includes one-click **CSV export** for Tally / Zoho Books.

---

## 1. Reporting Suite

| Report | Core Metrics & Columns | Primary User |
| :--- | :--- | :--- |
| **Executive Daily Pulse** | GMV, Net Revenue (excl. GST & refunds), AOV, Orders by State, UPI vs. Card vs. Wallet mix, Conversion Rate | Founder / `SUPER_ADMIN` |
| **GST & Finance Pack** | Sales Register grouped by **HSN code & GST rate** (`0%`, `5%`, `12%`, `18%`), **CGST/SGST** (intra-state) vs. **IGST** (inter-state), **Zero-Rated Export Register (GSTR-1 Table 6A under LUT)**, Shipping GST register, Credit Notes register, Section 52 ECO **GST TCS (0.5%)** & Section 194-O **TDS (0.1%)** summaries, Razorpay fee & settlement reconciliation | Finance / CA |
| **Vendor Performance** | Accrued vs. Payable balance, Pack SLA (`paid_at → manifested_at`), NDR % and RTO % per vendor, Breakage/claim rate per vendor | `OPS_STAFF` |
| **Inventory & FEFO Ageing** | Days of stock remaining, stock value in `<30`, `30–60`, `60–90` day expiry buckets, dead stock value | `CATALOG_STAFF` / Vendors |
| **Shipping Margin** | Customer shipping fee collected vs. actual `shipments.shipping_cost_paise` + replacement & RTO shipping loss | `OPS_STAFF` / Finance |
| **Customer Retention** | New vs. Returning revenue %, median days between repeat orders per category (ghee, oils, spices), top reorder SKUs, coupon ROI | Marketing / Founder |

---

## 2. Indian GST Calculation & Invoice Rules

- **Inclusive Pricing (Integer Paise):** When `price_includes_gst = TRUE`, extract tax cleanly from `line_total_paise` (already net of proportional `discount_paise`):
  - $\text{Taxable Value} = \text{round}\left(\frac{\text{Line Total} \times 10000}{10000 + \text{gst\_rate\_bps}}\right)$
  - $\text{GST Amount} = \text{Line Total} - \text{Taxable Value}$
- **Intra-State vs. Inter-State (Exact Odd-Paisa Split):** Compare dispatch origin state against customer shipping state:
  - **Same state (Intra-State):** Split GST into **CGST + SGST** using integer division so `cgst_paise + sgst_paise === gst_amount_paise` even when `gst_amount_paise` is odd:
    - `cgst_paise = Math.floor(gst_amount_paise / 2)`
    - `sgst_paise = gst_amount_paise - cgst_paise`
    - `igst_paise = 0`
  - **Different state (Inter-State):** `cgst_paise = 0`, `sgst_paise = 0`, `igst_paise = gst_amount_paise`.
- **GST on Shipping Fee (Composite Supply Rule):** Under Indian GST law, delivery charges collected on a bundled shipment attract the **highest `gst_rate_bps` among items in that shipment** (or `1800` bps = 18% SAC `996812` if billed standalone). Persist `shipping_gst_rate_bps` and `shipping_tax_paise` on `orders` and include shipping on the Tax Invoice.
- **Zero-Rated International Exports (Under LUT):** When `orders.is_export = TRUE` (`destination_country_code != 'IN'`), exports are **0% GST** (`cgst_paise = 0`, `sgst_paise = 0`, `igst_paise = 0`, `shipping_tax_paise = 0`) under First Rain Farms' annual GST Letter of Undertaking (`lut_number` + `iec_code`). Generate both an `EXPORT_INVOICE` (for GSTR-1 Table 6A) and a **Commercial Invoice & Packing List PDF** (with 8-digit ITC-HS codes for destination customs).
- **Sequential Immutable Numbering:** Generate race-free sequential fiscal-year numbers via PostgreSQL sequence / locked counter row inside the invoicing transaction:
  - Domestic Tax Invoices: `FRF/26-27/00001`
  - Zero-Rated Export Invoices: `FRF-EXP/26-27/00001`
  - Credit Notes: `FRF-CN/26-27/00001`
  - Never edit or delete an issued tax invoice; store generated PDFs in the **private Cloudflare R2 bucket** and record metadata in `invoices_and_credit_notes`.
