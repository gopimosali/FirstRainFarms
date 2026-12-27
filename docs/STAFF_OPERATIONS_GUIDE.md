# First Rain Farms — Staff & Operations User Guide

> **Audience:** Founders, operations managers, packing/fulfillment staff, customer support, and finance team members.  
> **In-app web viewer:** Open **User Guide** (`/admin/guide`) anytime from the Admin or Staff sidebar.  
> **For initial empty-store setup**, see [`docs/PRODUCT_ONBOARDING_GUIDE.md`](PRODUCT_ONBOARDING_GUIDE.md).  
> **For brand voice & photo standards**, see [`docs/BRANDING.md`](BRANDING.md).  
> **For developers & AI agents**, see [`docs/DEVELOPER_GUIDE.md`](DEVELOPER_GUIDE.md).

---

## 1. Quick Console Map

All staff and vendor logins require **Google Sign-In** at `/login` (Phone OTP is for customers only). Depending on your role, you will use one of three consoles:

| Console | URL | Who Uses It |
| :--- | :--- | :--- |
| **Admin Console** | `/admin` | Founders, Administrators, Order Managers, Catalog Managers, Finance, Marketing |
| **Staff Operations Desk** | `/staff` | Focused task queues for Product Approvals (`/staff/approvals`), Pack & Ship (`/staff/fulfillment`), and Customer Claims (`/staff/support`) |
| **Vendor Portal** | `/vendor` | Village farmers & producer groups (strictly scoped to their own products, orders, media, and earnings) |

---

## 2. Plain-English Glossary

| Term | What It Means in First Rain Farms |
| :--- | :--- |
| **Batch Code** | Unique lot ID for one harvest or production batch (e.g., `FRF-GHEE-261227` or `FRF-AMBA-DRUM-261225-002`). Tracks harvest date, best-before date, stock count, and generates a live customer traceability page at `/batch/<BATCH_CODE>`. |
| **UTR / UPI Reference** | The 12-digit transaction reference number from Google Pay, PhonePe, Paytm, or BHIM when a customer pays via Manual UPI. **Never trust a submitted UTR until you see the exact ₹ amount credited in your own UPI/bank app.** |
| **FEFO** | *First-Expired, First-Out.* When multiple batches exist for a product, checkout automatically reserves stock from the earliest-expiring valid batch first and blocks expired or near-expiry lots. |
| **Made-to-Order (MTO)** | Fresh produce picked after an order is paid (instead of pre-packed stock). The harvest batch code and harvest/expiry dates are stamped when dispatching the order. |
| **Seasonal Window** | Optional start & end dates (IST) for seasonal harvests (e.g., summer mangoes or winter jaggery). Outside the window, the storefront marks the item as seasonal/upcoming and prevents checkout. |
| **Delivery Zone (Manual vs. Shiprocket)** | Configured in `/admin/shipping`. Nearby orders within your farm/rider radius default to **Farmer / Local Rider (No AWB)**; farther orders default to **Courier / Shiprocket (AWB)**. You can override the mode per order during dispatch. |
| **Quarantine (Batch)** | Locking a bad, damaged, or recalled batch in `/admin/inventory` so checkout stops selling from it immediately without deleting historical records. |
| **Statutory Invoice / Credit Note** | Gap-free GST Tax Invoice (domestic) or Zero-Rated LUT Export Invoice (international) generated automatically when payment is confirmed. Refunds automatically issue a linked GST Credit Note. |
| **Platform FSSAI** | First Rain Farms is the sole Seller of Record and holds the platform-level FSSAI license in `/admin/settings`. Village farmers do **not** need individual FSSAI licenses to sell on the platform. |
| **Step-Up Sign-In Check** | Extra security check requiring a fresh Google login before high-risk actions: issuing refunds, executing vendor payouts, or editing team permissions. |
| **Vendor Ledger** | Permanent financial history for each village producer. Credits settle automatically **48 hours after domestic delivery** (or on `HUB_QC_PASSED` for international exports). |

---

## 3. Daily Order & Payment Playbook

### Step A: Check Pending UPI Payments (`/admin/orders`)

1. Open **Sales & Orders** (`/admin/orders`) or the **Dashboard** (`/admin`).
2. Look for **amber-highlighted rows** and the **top amber alert banner** — these are orders where the customer already submitted a UPI reference (`Verify UTR: ...`).
3. Click the order to open `/admin/orders/<id>`:
   - **Bright Amber Banner (`Action Required · Verify UPI Payment`):** Customer shared a UTR.
     1. Click **Copy** next to the UTR code and check the **Amount to Match** (e.g., `₹840.00`).
     2. Open your UPI / bank app and confirm **both the UTR and exact rupee amount** arrived.
     3. Click **Verify & Confirm Paid**, verify the pre-filled UTR, and click **Confirm PAID & Issue GST Invoice**.
     4. Payment is marked `PAID` and the statutory GST/Export invoice is generated automatically.
   - **Muted Grey Strip (`No UPI reference shared yet`):** Customer hasn't shared payment proof yet. Use the **WhatsApp** button to send a 1-click reminder, or click **Cancel** if the customer confirms they are not paying (this releases held stock immediately).
   - **Expired Order with Late Payment:** If a customer paid after the hold expired, open the order and click **Verify & Recover Payment** / **Recover Late Payment** after confirming the money in your UPI app.

> **Need to collect payment for a phone/WhatsApp order?** Go to **Payments & Invoices** (`/admin/payments`) and use the **Dynamic UPI QR Generator** to create a custom-amount QR code.

---

### Step B: Pack, Stamp Harvest Batch & Dispatch (`/admin/orders/<id>`)

Go to `/admin/orders?queue=to_ship` (or `/staff/fulfillment` for packing staff).

1. **Print the Invoice:** Click **Invoice** (or **Print Statutory Invoice**) to print the GST/LUT invoice for the parcel.
2. **Made-to-Order Fresh Items (if applicable):**
   - If you click **Assign Delivery / Ship** directly, the system automatically stamps today's harvest batch code (e.g., `FRF-AMBA-DRUM-261227-002`) and calculates the best-before date from the product's shelf life.
   - If the harvest happened on a different day (or you want a custom batch code), click **Custom Harvest Date** first, edit the batch code/dates, and save.
3. **Choose Dispatch Mode inside `Assign Delivery / Ship`:**
   - **Farmer / Local Rider (No AWB):** Enter rider name, optional phone, delivery slot/note, and rider payout/fuel cost (`₹`). Marks the order `SHIPPED` / out for delivery.
   - **Courier / Shiprocket (AWB):** Pick a courier preset (Shiprocket, India Post, DTDC, Blue Dart, Delhivery, DHL, FedEx), enter the **AWB / Tracking Number** (tracking URL auto-fills for major Indian couriers), and record actual courier cost (`₹`).
4. **Notify Customer:** Click the **WhatsApp** button — it pre-fills a context-aware message with the rider name or courier AWB & tracking link.
5. **Mark Delivered:** Once handed over (for local riders or manual couriers without webhook updates), open the order and click **Mark Delivered**.

---

## 4. Managing Stock & Batch Codes (`/admin/inventory`)

### How to Name a Batch Code
Keep batch codes short, uppercase, and unique per harvest/production lot:
- **Recommended pattern:** `FRF-<PRODUCT>-<YYMMDD>` (add `-B2` if packing a second lot the same day)
- **Examples:** `FRF-GHEE-261227`, `FRF-HONEY-261227-B2`, `FRF-PICKLE-DEC01`

### Everyday Inventory Tasks
- **Adding fresh stock:** Open `/admin/inventory` (or edit the product) and add a **new batch** with its own harvest date, expiry date, and opening quantity. Avoid silently overwriting an old batch's expiry date with a new harvest.
- **QR Traceability Labels:** Every active batch has a live page at `https://firstrainfarms.com/batch/<BATCH_CODE>`. Print the batch code (and optional QR link) on jars/packets so buyers can verify origin and harvest date.
- **Damaged / Expired / Recalled Lots:** Quarantine or adjust down the affected batch in `/admin/inventory`.
- **Food Safety Rule:** **Never restock returned or RTO food packages** back into sellable inventory.

---

## 5. Catalog, Photos & Brand Standards

- **Products (`/admin/products`):** Uses a 3-column editor for details, variants (pack sizes, MRP, selling price, GST/HSN, weight), harvest journey steps, seasonal dates, and opening batch stock.
- **Vendor Submissions (`/staff/approvals` or `/admin/products`):** New vendor products start in review and must be approved (`products:approve`) before appearing in `/shop`.
- **Photos & Media (`/admin/media`):** Upload clean, authentic village/product photos. Approved uploads are promoted to the public CDN.
- **Strict Brand Claim Guardrails (see [`docs/BRANDING.md`](BRANDING.md)):** Never write **organic**, **A2**, **chemical-free**, **medicinal**, or **export-certified** unless verified documentation exists. Focus on real stories: village origin, traditional preparation, harvest date, and farmer/producer craft.

---

## 6. Delivery Zones, Returns, Refunds & Payouts

| Area | Console Page | Key Operational Rules |
| :--- | :--- | :--- |
| **Delivery Zones & PINs** | `/admin/shipping` | Manage serviceable PIN codes, local farm rider radius (km), shipping rate slabs, and weekly international export corridors. |
| **Returns & Breakage Claims** | `/admin/returns` (or `/staff/support`) | Review customer photo proof for leaked/broken jars; approve store wallet credit or replacement. International damaged jars are resolved via refund/wallet credit (never air-reshipped standalone). |
| **Refunds** | `/admin/orders/<id>` → **Refund** | Requires `orders:refund` + fresh Google sign-in. Automatically applies the refund waterfall (Razorpay/gateway first, customer wallet remainder second) and issues a GST Credit Note. |
| **Vendors & Payouts** | `/admin/vendors` | Onboard village farmers, set commission %, view settled balances, and record bank/UPI payout UTRs (`payouts:execute` + fresh sign-in). |
| **Coupons & Reviews** | `/admin/marketing` | Create non-stackable discount coupons (platform or vendor funded) and approve/hide customer reviews. |
| **Sales & GST Reports** | `/admin/reports` | View revenue, AOV, vendor performance, GST HSN Table 12 summary, and export CSVs for orders and GST filing. |
| **Store Settings** | `/admin/settings` | Update the live storefront announcement bar, platform FSSAI license, UPI ID / Bank details, and WhatsApp support number. |
| **Team & Activity Log** | `/admin/staff`, `/admin/audit` | Invite staff/vendors with a role template, customize granular permissions, revoke sessions, and audit privileged actions. |

---

## 7. Team Role Cheat Sheet (`/admin/staff/invite`)

| Role Template | Best For | Key Boundaries |
| :--- | :--- | :--- |
| **Super Admin** | Founders | Full access to all 21 permissions |
| **Administrator** | Senior ops lead | Broad ops & store settings; **cannot** issue refunds, execute payouts, or manage team access |
| **Order Manager** | Daily order desk | Verify UPI payments, pack/ship, shipping zones, claims, customers |
| **Fulfillment Staff** | Warehouse / packing | Pack & ship paid orders, manage stock batches; **cannot** verify payments or issue refunds |
| **Catalog Manager** | Merchandising | Products, categories, media, approvals, stock batches |
| **Catalog Reviewer** | Quality moderator | Approve vendor products & moderate reviews only |
| **Customer Support** | Buyer care | View orders & customers, resolve claims, moderate reviews |
| **Finance Manager** | Accounting | Verify payments, refunds, vendor payouts, GST reports, audit log |
| **Marketing Manager** | Growth | Coupons, media, review moderation, analytics |
| **Vendor** | Village producer | Own products, media, orders, and payout statements only (`/vendor`) |

---

## 8. Common Questions & Troubleshooting

- **Why is a product showing "Out of Stock" or "Seasonal" even though we created it?**
  Check: (1) Product status is `APPROVED` / published, (2) If it has a **Seasonal Window**, today's IST date falls inside the window, (3) At least one `ACTIVE` batch has available stock (`on_hand - reserved > 0`) and enough remaining shelf life (`expiry_date` beyond minimum shippable days), or for MTO items an active harvest window has remaining capacity.
- **Why did the Refund or Payout button ask me to sign in again?**
  High-risk financial and access actions require **step-up authentication** (a recent Google OAuth sign-in). Sign out/in with Google and retry.
- **Why hasn't a village vendor's balance become payable yet?**
  Domestic orders settle into payable balance **48 hours after `DELIVERED`** (to allow the customer claim window). International export orders settle on **`HUB_QC_PASSED`**. Open payment disputes freeze unsettled payouts until resolved.
- **How do I check who changed a price, confirmed a payment, or edited permissions?**
  Open **Activity Log** (`/admin/audit`) or scroll to the **Order Audit Timeline** at the bottom-right of any order detail page.
