# First Rain Farms — Zero-to-Live Product & Store Onboarding Guide

This guide walks you through onboarding **First Rain Farms** starting from a **completely empty database** (zero users, zero vendors, zero categories, zero shipping profiles, zero PIN codes, and zero products) all the way to live, purchasable products on the storefront.

> **Why order matters:** Several records in PostgreSQL depend on parent records (for example, a product cannot be created without a **Category**, a **Vendor**, and a **Shipping Profile**; a customer cannot check out without **Serviceable PIN Codes**). Follow the steps below in exact order.

---

## Dependency Order at a Glance

```text
Step 0: Bootstrap Super Admin & Sign In with Google
   ↓
Step 1: Configure Store Settings (Announcement Bar, UPI/Bank, WhatsApp, Care Email)
   ↓
Step 2: Load Shipping Foundation (Shipping Profiles, Serviceable PIN Codes, Optional Export Slabs)
   ↓
Step 3: Create Store Categories (/admin/categories/create)
   ↓
Step 4: Register Village Producer / Vendor (/admin/vendors/create)
   ↓
Step 5: Upload Product Photos (/admin/media)
   ↓
Step 6: Create & Publish Products + Pack Sizes + Harvest Stock Batches (/admin/products/create)
   ↓
Step 7: Verify Storefront Visibility, QR Batch Page & Test Order
```

---

## Step 0: Bootstrap Your Super Admin Account

On a fresh database (`public.users` and `public.permission_user` are empty):

1. Ensure Drizzle migrations (`0000`–`0011`) have been applied to Supabase (`set -a; . ./.env.local; set +a; npm run db:migrate`).
2. Run the bootstrap CLI with your Google email address:
   ```bash
   npm run admin:bootstrap -- founder@gmail.com
   ```
   This creates/activates your user record and grants all **21** `super_admin` permissions in `public.permission_user`.
3. Open `/login` and click **Continue with Google** using that exact email.
4. Open `/admin` to verify you can enter the Admin Console.

*(Optional)* Invite additional team members later via **Team & Access → Invite Member / Vendor** (`/admin/staff/invite`), where selecting a role auto-populates its grouped permissions for customization.

---

## Step 1: Configure Store Settings

Open **Admin → Store Settings** (`/admin/settings`) and save both cards:

1. **Storefront Announcement Bar** (`storefront_announcement_bar`):
   - Toggle **Show on storefront** ON.
   - Enter your top strip message (e.g., `Free India delivery above ₹999 · QR-traced fresh batches · Worldwide dispatch every Friday`).
   - Optionally add a safe link URL (e.g., `/shop` or `/seasonal`), or leave blank for plain text.
2. **UPI Payment & Support Settings** (`manual_payment_and_support`):
   - **UPI ID** (e.g., `firstrainfarms@okhdfcbank`) & **UPI Payee Name** (`First Rain Farms`) — powers automatic dynamic UPI QR codes with exact order amounts at checkout and the custom-amount QR generator in Admin Settings & Payments
   - **WhatsApp Support Number** (with country code, e.g., `+919876543210`)
   - **Support Email** (e.g., `care@firstrainfarms.com`)
   - **Payment Instruction Note** shown to shoppers at checkout

> When `RAZORPAY_KEY_SECRET` is not set yet, checkout automatically generates a dynamic UPI QR code (`upi://pay?pa=...&pn=...&am=...&cu=INR&tn=...`) using your configured UPI ID, pre-filling the exact order amount (`am`) and order number (`tn`), and holds stock for 24 hours for manual UTR verification. See `docs/modules/05-cart-checkout-and-payments.md` (Section 5) for full UPI URI parameter details.

---

## Step 2: Load Mandatory Shipping Foundation (Empty DB Prerequisite)

Every product variant requires a `shipping_profile_id` (`NOT NULL` foreign key), and every domestic India checkout checks `serviceable_pincodes`. Because these logistics tables are configured in the database before products are added, run the SQL below in **Supabase SQL Editor** (or via your migration/seed script) once on an empty database.

### 2A. Shipping Profiles (Required Before Creating Any Product)

```sql
INSERT INTO public.shipping_profiles
  (code, name, requires_local, base_fee_paise, free_above_paise, dispatch_cutoff_ist, no_dispatch_weekdays)
VALUES
  ('PAN_INDIA_DRY', 'Pan-India Dry Staples',          false, 6900, 99900, 15, '[]'::jsonb),
  ('GLASS_FRAGILE', 'Glass Jar Eco-Safe (Hub)',       false, 8900, 99900, 14, '[5,6]'::jsonb),
  ('LOCAL_FRESH',   'Local Fresh Harvest Delivery',   true,  4900, 59900, 10, '[]'::jsonb)
ON CONFLICT (code) DO NOTHING;
```

- Money is stored in **integer paise** (`6900` = ₹69, `99900` = ₹999).
- `no_dispatch_weekdays`: `[5,6]` skips Friday/Saturday dispatch for fragile/perishable packs if needed.

### 2B. Serviceable India PIN Codes & Distance Slabs (Required for PDP PIN Check & Domestic Checkout)

> **Recommended:** Use the visual **Admin → Delivery Zones** console (`/admin/shipping`) instead of writing SQL by hand!
> - **PIN Radius Finder (Map):** Pick any village farm shortcut (auto-populated from active vendors' `pickupPincode`), PIN code, or lat/lng + km radius to enable surrounding PINs as **Manual (Farmer / Local Rider)** or **Shiprocket** and toggle **Local Fresh (1–2d)**.
> - **Distance Slabs & Rates (km):** Configure your **Default Origin Hub**, road factor (`1.25×`), **Auto-Origin from Vendor's Pickup PIN** (`Manual Zones Only` recommended so each village vendor's orders automatically measure km from their own `pickupPincode`), and separate km slabs for Manual vs. Shiprocket.
> - **Unlisted PINs remain blocked** at both `/api/shipping/quote` and `/api/checkout/create-order`.

If you want to seed initial PIN codes via SQL on an empty database:

```sql
INSERT INTO public.serviceable_pincodes
  (pincode, city, state, local_fresh_ok, dispatch_mode, delivery_slots)
VALUES
  ('505455', 'Karim Nagar', 'Telangana', true,  'MANUAL',     '["Morning 8am-12pm","Evening 4pm-8pm"]'::jsonb),
  ('500081', 'Hyderabad',   'Telangana', true,  'MANUAL',     '["Morning 8am-12pm","Evening 4pm-8pm"]'::jsonb),
  ('560001', 'Bengaluru',   'Karnataka', false, 'SHIPROCKET', '[]'::jsonb)
ON CONFLICT (pincode) DO NOTHING;
```

> **Important:** Products assigned to `LOCAL_FRESH` can only be checked out to PIN codes where `local_fresh_ok = true`. You can edit any village vendor's **Pickup PIN Code** and full profile anytime at `/admin/vendors/[id]`.

### 2C. Optional — Weekly International Export Slabs & First Open Batch

Only needed if you will mark products as **Export Eligible** for weekly Friday global dispatch:

```sql
-- Weight-slab rates (in INR paise)
INSERT INTO public.shipping_zone_rates
  (corridor, country_codes_json, min_weight_grams, max_weight_grams, shipping_fee_paise, handling_fee_paise, estimated_days_min, estimated_days_max, is_active)
VALUES
  ('US_CA', '["US","CA"]'::jsonb, 1,    1000, 189900, 20000, 5, 8,  true),
  ('US_CA', '["US","CA"]'::jsonb, 1001, 2500, 299900, 25000, 5, 8,  true),
  ('UK_EU', '["GB","DE","FR"]'::jsonb, 1, 1000, 179900, 20000, 5, 8, true),
  ('UAE_SG','["AE","SG"]'::jsonb, 1,    1000, 129900, 15000, 4, 7,  true);

-- Open weekly Friday export dispatch batch (update dates to the upcoming Wed cutoff / Fri dispatch)
INSERT INTO public.export_dispatch_batches
  (batch_code, corridor, cutoff_at, scheduled_dispatch_date, courier_provider, status)
VALUES
  ('INTL-2026-W52-US', 'US_CA', '2026-12-23T18:29:00Z', '2026-12-25', 'SHIPROCKETX', 'OPEN'),
  ('INTL-2026-W52-UK', 'UK_EU', '2026-12-23T18:29:00Z', '2026-12-25', 'SHIPROCKETX', 'OPEN')
ON CONFLICT (batch_code) DO NOTHING;
```

---

## Step 3: Store Categories & Catalog Taxonomy

Open **Admin → Categories** (`/admin/categories`) to manage your parent categories, subcategories, sort order, and visibility.

### 3A. Master 14-Category Structure (Customer-Intent First)

| # | Parent Category | Canonical URL Slug | Launch Status | Examples |
| :---: | :--- | :--- | :---: | :--- |
| 1 | **Ghee & Traditional Dairy** | `ghee-and-dairy` | Active | Cultured cow ghee, buffalo ghee |
| 2 | **Cold-Pressed Oils** | `cold-pressed-oils` | Active | Groundnut, sesame/gingelly, coconut, mustard oils |
| 3 | **Spices, Masalas & Podis** | `spices-and-masalas` | Active | Turmeric, Guntur chilli, curry leaf podi, sambar/rasam masalas |
| 4 | **Traditional Pickles & Chutneys** | `pickles-and-chutneys` | Active | Avakaya mango, gongura, tomato, amla, drumstick pickle, thokku |
| 5 | **Millets, Grains & Pulses** | `grains-and-millets` | Active | Foxtail/little/kodo millets, heritage rice, unpolished dals |
| 6 | **Traditional Flours & Food Mixes** | `flours-and-food-mixes` | Active | Millet flours, idli/dosa mixes, sprouted ragi & breakfast mixes |
| 7 | **Natural Sweeteners & Honey** | `natural-sweeteners` | Active | Raw forest/farm honey, sugarcane & palm jaggery, bellam |
| 8 | **Herbal, Leaf & Plant Powders** | `herbal-and-leaf-powders` | Active | **Drumstick (Moringa) leaf powder**, curry leaf, amla, hibiscus, tulsi |
| 9 | **Traditional Snacks & Sweets** | `traditional-snacks-and-sweets` | Active | Jaggery chikkis, sunnunda, ragi laddu, millet savouries |
| 10 | **Nuts, Seeds & Dry Fruits** | `nuts-seeds-and-dry-fruits` | Active | Roasted peanuts, cashews, flax/pumpkin/sunflower seeds |
| 11 | **Coffee, Tea & Herbal Infusions** | `coffee-tea-and-infusions` | Active | Filter coffee powder, farm coffee beans, green & herbal teas |
| 12 | **Traditional Kitchen Essentials** | `traditional-kitchen-essentials` | Future (Inactive) | Papads, appalams, sun-dried vegetables & vadiyalu |
| 13 | **Fresh Farm Produce** | `fresh-farm-produce` | Active | **Fresh drumsticks**, leafy greens, seasonal mangoes & farm fruits |
| 14 | **Natural Personal Care** | `natural-personal-care` | Future (Inactive) | Handmade herbal soaps, herbal hair oils, plant-based skincare |

### 3B. Keep Four Concepts Strictly Separate (As You Scale)

Never bloat your category tree with shipping rules, pack sizes, or marketing campaigns:
1. **Categories** (*What is the product?*): e.g., `Cold-Pressed Oils` → `Groundnut Oil`. Never change a published category slug casually without setting up a redirect.
2. **Attributes & Variants** (*Pack/product properties*): e.g., `Wood-pressed`, `500 ml`, `Glass Jar`, `Export PET`.
3. **Collections / Campaigns** (*How you merchandise products*): *Village Essentials*, *Farm to Family*, *Festive Harvest*, *Heritage Foods*, *Pure & Natural*, *Seasonal Harvest* — curated around First Rain Farms' three brand pillars (**Traditional Foods**, **Farm Harvest**, **Nature's Goodness**).
4. **Shipping Profiles & Tax (Variant-Level Only):** Never hardcode GST or shipping against a category. Always assign `hsn_code`, `gst_rate_bps`, and `shipping_profile_id` on each **variant**, and verify GST rates with your CA.

> **Claims & Compliance Guardrail:** Never publish claims such as *"organic"*, *"A2"*, *"medicinal"*, *"chemical-free"*, or *"export-certified"* on titles, descriptions, or packaging unless the producer holds valid, verifiable certification/lab proof for that batch.

---

## Step 4: Register Your First Village Producer / Vendor

Every product belongs to a verified producer (`products.vendor_id`), even when sold under the **First Rain Farms** brand (`PRINCIPAL_INVENTORY` — First Rain Farms is the sole Seller of Record).

Open **Admin → Vendors → Register Vendor** (`/admin/vendors/create`) and fill in:

| Field | Requirement | Example / Notes |
| :--- | :--- | :--- |
| **Business / Farm Name** * | Required | `Srinivasa Village Dairy Collective` (or `First Rain Farms Own Hub` for in-house packed goods) |
| **Contact Person** * | Required | Producer lead or hub manager name |
| **Contact Email** * | Required | Producer email address |
| **Contact Phone** * | Required | `+919876543210` |
| **Village / District / State** * | Required | e.g. `Tenali` / `Guntur` / `Andhra Pradesh` (determines 2-digit GST State Code for CGST/SGST vs IGST) |
| **Pickup PIN Code** * | Required (6 digits) | `522201` |
| **Who Packs & Ships Orders?** * | Required | `Packed & Shipped by First Rain` (`HUB_CONSOLIDATED`, recommended — required for international exports), `Shipped Directly by Producer` (`VENDOR_DIRECT`), or `Local Fresh Delivery` (`LOCAL_DELIVERY`) |
| **Producer FSSAI License # & Expiry** | **Optional** (collapsed section) | **Not required for village farmers or farmer groups.** First Rain Farms holds the platform-level FSSAI license in **Admin → Store Settings** (`/admin/settings`). Only enter if this supplier is a licensed mill or FPO. |
| **Platform Commission (bps)** | `0–5000` | `1500` = `15%` (`0` for First Rain's own in-house hub) |
| **Tax Model** | Default recommended | `PRINCIPAL_INVENTORY` (First Rain Farms issues unified GST/Export invoices) |
| **GSTIN** | Optional | Required only if `MARKETPLACE_ECO` is selected |
| **Initial Status** * | Must be `ACTIVE` to sell | Set to `ACTIVE` once verified (`PENDING_APPROVAL` / `SUSPENDED` hides products from storefront) |
| **Village Origin Story** | Recommended | Displayed on product pages and QR batch traceability pages (`/batch/[code]`) |

### Optional: Give the Producer Vendor Console Access
If the producer will upload their own products/photos or pack orders:
1. Open **Admin → Team & Access → Invite Member / Vendor** (`/admin/staff/invite`).
2. Enter the producer's **Google Email**, choose Role **Vendor**, and select their **Farm / Vendor Account**.
3. Ask them to sign in with Google at `/login` → they will automatically enter `/vendor` (strictly isolated to their own products, photos, and orders).

---

## Step 5: Prepare & Upload Product Photos

Before creating products, prepare a cohesive **4–5 photo documentary set** per product (1 **Main Hero** + 4 **Timeline Stage** photos for *"From First Rain to Life"*) and upload them inside the Product Editor (or in **Admin → Photos & Media** `/admin/media`):

- **Recommended Format & Size:** `1200×900` (`4:3` landscape) `WebP`, **`< 150 KB`** per photo for fast 4G Indian mobile loading.
- **Mandatory First Rain Farms Watermark:** Composite the official **First Rain Farms** logo (`public/brand/logos/logo-horizontal-light.webp` on a subtle translucent cream pill, or `public/brand/logos/logo-circular-icon.webp`) in the **bottom-right corner** (`24 px` inset) on every product image during optimization—never rely on AI-drawn text/logos. See [docs/BRANDING.md](BRANDING.md#product-image-watermark-standard-mandatory-on-every-product-photo) for exact placement and opacity rules.
- **Descriptive R2 Filenames (No UUIDs):** Uploads from the Product Editor automatically keep the product slug and role/count (`products/<slug>/<slug>-hero-1-<hex>.webp`, `<slug>-photo-2-<hex>.webp`, `<slug>-timeline-1-<hex>.webp`..`timeline-4-<hex>.webp`).
- **No SVGs:** SVG uploads are intentionally blocked for security.
- **Alt Text:** Add plain-English descriptions in `/admin/media` (e.g., *"500ml glass jar of cultured village cow ghee on a wooden veranda table"*) for SEO and accessibility, avoiding unverified claims (*organic*, *A2*, *chemical-free*).

---

## Step 6: Product Data Collection Sheet (Gather Before Entering)

Collect this exact information for every product you want to onboard so you can enter it in one clean pass at **Admin → Products → Add Product** (`/admin/products/create`):

### A. Product-Level Fields

| Editor Section | Field | Required? | Rules & Example |
| :--- | :--- | :---: | :--- |
| **General** | Product Name | **Yes** | 3–200 chars, e.g. `Pure Cultured A2 Cow Ghee` |
| **General** | Short Tagline / Subtitle | Optional | e.g. `Hand-churned bilona method from grass-fed village cows` |
| **General** | Full Description | **Yes** | Min 10 chars; taste, aroma, process, usage tips |
| **Product Details** | Ingredients | **Yes** | e.g. `100% Pure Cultured A2 Cow Milk Fat (No preservatives or added colour)` |
| **Product Details** | Storage Instructions | Optional | e.g. `Store in a cool, dry place. Always use a dry spoon.` |
| **Product Details** | Village Origin | **Yes** | e.g. `Tenali Village` |
| **Product Details** | State Origin | **Yes** | e.g. `Andhra Pradesh` |
| **Product Details** | Shelf Life (Days) | **Yes** | Total days from harvest/packing to expiry (e.g. `270` for ghee, `365` for spices, `5` for fresh fruit) |
| **Product Details** | Min Shippable Days (India) | **Yes** | Default `15` — batches expiring sooner than this will NOT be sold |
| **Photos & Videos** | Gallery Photos | Recommended | Pick from Media Library or upload; set the #1 image as **Main Photo** |
| **Right Sidebar** | **Product Category** | **Yes** | Pick from Step 3 categories |
| **Right Sidebar** | **Village Producer** | **Yes** | Pick from Step 4 active vendor |
| **Search Engine** | Web Link (URL) | Auto-filled | Lowercase letters, numbers & hyphens, e.g. `pure-cultured-a2-cow-ghee` |

### B. Variant / Pack Size Fields (At Least 1 Active Variant Required)

If a product comes in multiple sizes (e.g., `250 ml Trial Jar`, `500 ml Glass Jar`, `1 L Family Jar`), enable **Multiple Pack Sizes / Options** in the **Options & Variations** section:

| Field | Required? | Rules & Example |
| :--- | :---: | :--- |
| **Pack Size / Label** | **Yes** | e.g. `500 ml Glass Jar` |
| **SKU Code** | **Yes (Unique)** | Letters, numbers, `-`, `_`, `.` only — e.g. `FRF-GHEE-500ML` |
| **Packaging Type** | **Yes** | `GLASS_JAR`, `PET_EXPORT`, `TIN`, `POUCH`, or `BOX` |
| **Trial / Starter Pack?** | Optional | Check for small sample sizes (shows under *Try Starter Packs*) |
| **Original Price (MRP ₹)** | **Yes** | Must be `> 0`, e.g. `1099` |
| **Selling Price (₹)** | **Yes** | Must be `> 0` and **`<= MRP`**, e.g. `949` (tax-inclusive) |
| **HSN Code** | **Yes** | 4–8 digit Indian GST HSN code (see cheat sheet below) |
| **GST Rate** | **Yes** | `0%`, `5%`, `12%`, `18%`, or `28%` (stored as basis points `0/500/1200/1800/2800`) |
| **Net Weight (grams)** | **Yes** | Product weight only, e.g. `500` |
| **Packed Gross Weight (grams)** | **Yes** | Product + jar + bubble wrap + box, e.g. `780` (used for courier weight quotes) |
| **Box Dimensions (cm)** | **Yes** | Length × Width × Height, e.g. `12 × 12 × 16` (used for volumetric weight) |
| **Shipping Profile** | **Yes** | Pick from Step 2A (`GLASS_FRAGILE`, `PAN_INDIA_DRY`, or `LOCAL_FRESH`) |

### C. Opening Harvest Stock Batch (Required to Show "In Stock")

Every active variant needs at least 1 `ACTIVE` batch with available stock and a valid expiry window:

| Field | Required? | Rules & Example |
| :--- | :---: | :--- |
| **Opening Stock (Units)** | **Yes** | Integer `>= 1` to show In Stock, e.g. `40` |
| **Batch Code** | **Yes (Unique)** | Printed on your jar QR label, e.g. `FRF-GHEE-2612A` → creates live QR page at `/batch/FRF-GHEE-2612A` |
| **Harvest / Packed Date** | **Yes** | `YYYY-MM-DD` (today or earlier) |
| **Best Before / Expiry Date** | **Yes** | `YYYY-MM-DD` — **must be greater than `today (IST) + min_shippable_days`** (and `> today + min_shippable_days_intl` for international orders) |

### D. Optional — International Weekly Export Fields

Enable **Allow International Weekly Export** in **Delivery & Shipping** ONLY if the product is shelf-stable and customs-safe:
- **Export Packaging:** Prefer `PET_EXPORT`, `TIN`, or `POUCH` over heavy glass jars when possible.
- **8-Digit Export HS Code (ITC-HS):** e.g. `04059020` (Ghee), `09103030` (Turmeric powder).
- **Min Shippable Days (International):** Default `75` (60–90 days buffer for Friday consolidation + customs).
- **Restricted Countries:** Add 2-letter ISO codes where local biosecurity blocks the food (e.g., `["AU", "NZ"]` for ghee, honey, or dairy).

### Common Indian Food HSN & GST Cheat Sheet (Verify with Your CA)

| Product Category | Typical HSN | Typical GST Rate |
| :--- | :--- | :---: |
| Pure Cow Ghee | `0405` | `12%` (`1200 bps`) |
| Cold-Pressed Groundnut / Sesame / Coconut Oil | `1508` / `1515` / `1513` | `5%` (`500 bps`) |
| Turmeric, Chilli, Coriander & Ground Spices | `0910` / `0904` | `5%` (`500 bps`) |
| Homemade Pickles (Avakaya, Gongura, Mango) | `2001` | `12%` (`1200 bps`) |
| Unpolished Millets & Pulses (Pre-packaged & labelled) | `1008` / `0713` | `5%` (`500 bps`) |
| Fresh Fruits & Vegetables (Unprocessed) | `0804` / `0709` | `0%` (`0 bps`) |

> **Publish Step:** In the right sidebar, check the 5-item **Readiness Checklist**. Admins with `products:approve` can click **Publish Live** immediately; Vendors clicking **Submit for Approval** send the product to **Admin → Products** (`PENDING_REVIEW`) and **Staff → Product Approvals** (`/staff/approvals`).

---

## Worked Example: Onboarding Your First Product

Use this template as a reference when entering your first SKU at `/admin/products/create`:

- **Product Name:** `Pure Cultured A2 Cow Ghee`
- **Subtitle:** `Small-batch wooden bilona ghee from free-grazing village cows`
- **Category:** `Pure Ghee & Cold-Pressed Oils`
- **Village Producer:** `Srinivasa Village Dairy Collective`
- **Village / State:** `Tenali` / `Andhra Pradesh`
- **Ingredients:** `100% Pure Cultured A2 Cow Milk Fat`
- **Shelf Life:** `270` days · **Min Shippable (India):** `15` days
- **Variant 1 (Trial):** Label `250 ml Glass Jar` · SKU `FRF-GHEE-250ML` · MRP `₹549` · Sale `₹499` · HSN `0405` · GST `12%` · Net `250g` / Gross `420g` · `10×10×13 cm` · Profile `GLASS_FRAGILE` · Stock `30` · Batch `FRF-GHEE-2612T`
- **Variant 2 (Standard):** Label `500 ml Glass Jar` · SKU `FRF-GHEE-500ML` · MRP `₹1099` · Sale `₹949` · HSN `0405` · GST `12%` · Net `500g` / Gross `780g` · `12×12×16 cm` · Profile `GLASS_FRAGILE` · Stock `50` · Batch `FRF-GHEE-2612A`
- **Action:** Click **Publish Live**.

---

## Step 7: Go-Live Verification Checklist

After publishing your first product, run this 3-minute end-to-end check before sharing your site with customers:

1. **Storefront Listing (`/shop`):** Confirm the product card shows the right photo, selling price, MRP strikethrough, and **In Stock** badge.
2. **Product Page (`/products/<your-slug>`):**
   - Switch between pack sizes/variants and confirm price & SKU update.
   - Test a seeded PIN code from Step 2B (e.g., `522001`) in the delivery checker — confirm it reports serviceable.
3. **QR Traceability Page (`/batch/<your-batch-code>`):** Open `/batch/FRF-GHEE-2612A` and verify harvest date, expiry date, village origin, and FSSAI number render cleanly.
4. **End-to-End Test Order:**
   - Add 1 unit to Cart → open `/checkout` → place a test order with a valid PIN from Step 2B.
   - Confirm `/order-success/[id]` shows your real UPI ID & bank details from Step 1.
   - Open **Admin → Orders** (`/admin/orders`), open the test order, click **Cancel** (to release the reserved test stock cleanly) — or test **Confirm Paid → Print GST Invoice → Ship Manually**.

---

## Troubleshooting: "Why Isn't My Product Showing on `/shop`?"

A product only appears on the live storefront when **all 4 conditions** are true at once:

| # | Requirement | Where to Check & Fix |
| :---: | :--- | :--- |
| 1 | Product `approval_status` is **`APPROVED`** | **Admin → Products** (`/admin/products`) — Drafts and Pending Review products stay hidden. |
| 2 | Vendor `status` is **`ACTIVE`** | **Admin → Vendors** (`/admin/vendors/[id]`). |
| 3 | Product has at least **1 active variant** (`is_active = true`) | **Admin → Products → Edit** (`/admin/products/[id]/edit`). |
| 4 | Variant has at least **1 `ACTIVE` batch** with `(on_hand - reserved) > 0` **AND** `expiry_date > today (IST) + min_shippable_days` | **Admin → Stock & Batches** (`/admin/inventory`) — near-expiry batches are automatically skipped so stale food is never sold. |

*(FSSAI compliance is held at the platform level by First Rain Farms in **Admin → Store Settings**, with optional per-product overrides — village farmers are never auto-gated by individual vendor FSSAI fields.)*
