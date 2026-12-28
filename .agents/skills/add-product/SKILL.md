---
name: add-product
description: Use when asked to add, onboard, or list a First Rain Farms product. Collects product name, category (matching the catalog and designing a new category only when none fits), village producer/vendor (onboarding one if missing), and listing data, then enters it through the Admin Console in a live browser (Copilot Browser) and verifies the saved result.
---

# Skill: Add Product (Browser-Driven)

This is a **data-entry workflow**, not a code change. Always go through the real console UI so `requirePermission`, Zod validation, `inventory_movements`, and `audit_logs` all run. Never insert products, categories, or vendors with SQL, seed files, or ad-hoc scripts.

Reference: [Zero-to-Live Product Onboarding Guide](../../../docs/PRODUCT_ONBOARDING_GUIDE.md).

## 0. Browser Setup

1. Load the `browser-use` skill (run `activate` first if the browser isn't registered). Discover the browser tools with the tool search tool before calling them.
2. Confirm the target app URL with the user if unclear. Local dev: `npm run dev` → `http://localhost:3000`.
3. The operator must already be signed in. Staff/Admin login is **Google OAuth only** — never type passwords or OTPs, and never attempt Phone OTP elevation. If signed out, hand off to the user to sign in, then continue.
4. Permissions needed on the signed-in account:

   | Action | Permission |
   |---|---|
   | `/admin/products/create` (or vendor-scoped `/vendor/products/create`), **Save as Draft**, **Submit for Approval** | `products:write` |
   | **Publish Product Live** (otherwise only Submit for Approval is shown) | `products:approve` (platform staff only) |
   | Create / activate a category | `categories:manage` |
   | Onboard a vendor at `/admin/vendors/create` | `vendors:manage` |

   If a page redirects or returns 403, stop and tell the user which permission is missing. Vendor `products:write` does not grant taxonomy or vendor access.

## 1. Collect Product Name and Check for Duplicates

- Ask for the customer-facing **product name** if missing. If it could mean different products (fresh drumsticks vs. dried moringa leaf powder), clarify the form first.
- Search `/admin/products` for an existing or near-duplicate listing; if found, ask before creating another.

## 2. Resolve the Category — Design One Only If None Fits

- Treat the category as optional input: verify a supplied category, or recommend one. Read the **Product Category** options on `/admin/products/create` or the list at `/admin/categories` (names, slugs, parents, visibility). Reuse the most specific suitable **active** category.
- If you cannot inspect the live catalog, use the guide's [taxonomy](../../../docs/PRODUCT_ONBOARDING_GUIDE.md#step-3-store-categories--catalog-taxonomy) and label the recommendation unverified.
- If none fits, **design** a category and confirm it with the user (`ask_user`) before creating it:
  - **Category Name:** customer-facing and story-friendly (e.g. "Cold-Pressed Oils", "Heirloom Millets"); no "Misc"/"Others".
  - **Web Link (URL):** unique lowercase kebab-case slug.
  - **Parent Category:** an existing parent, or a reason it must be top-level.
  - **Sort Order:** next free multiple of 10 among siblings.
  - **Active on Storefront:** checked unless the user wants it hidden.
  - Explain what belongs there and why existing categories don't fit. Never turn pack sizes, packaging, promotions, or shipping rules into categories.
- Create it at `/admin/categories/create` → **Create Category** (or activate via the category editor). Verify it on `/admin/categories`, then reload the product editor so the new option appears. If you lack `categories:manage`, hand the proposal to a category manager.

## 3. Resolve the Vendor / Village Producer

- Read the **Village Producer** options (format `Business Name (Village)`) or `/admin/vendors`. Match by business name and village; ask if ambiguous. Vendor-console users are auto-scoped to their own vendor — skip this step for them.
- If the vendor is missing, ask whether to onboard it. Never invent compliance data. Collect for `/admin/vendors/create`: **Business / Farm Name, Contact Person, Contact Email, Contact Phone, Village, District, State, Pickup PIN Code** (6 digits), **Who Packs & Ships Orders?** (`Packed & Shipped by First Rain` / `Shipped Directly by Producer` / `Local Fresh Delivery`), Commission (bps, default 1500), Tax Model (default `PRINCIPAL_INVENTORY`), optional GSTIN, Initial Status, Village Origin Story. Village farmers/groups do **not** need an FSSAI license — First Rain Farms holds the platform FSSAI license in `/admin/settings` (producer FSSAI fields are strictly optional under a collapsed `<details>` section).
- Warn the user if the vendor's status isn't `ACTIVE` — inactive producers' products stay hidden from the storefront.

## 4. Collect the Remaining Listing Data

Use the guide's [data collection sheet](../../../docs/PRODUCT_ONBOARDING_GUIDE.md#step-6-product-data-collection-sheet-gather-before-entering). Gather missing items in one focused `ask_user` form. Editor defaults are **not** confirmed facts.

| Data | Editor section → label | Rules |
|---|---|---|
| ★ Product name | General → **Product Name \*** | 3–200 chars |
| Short description | General → **Short Description** | Optional, ≤ 255 chars |
| ★ Story / description | General → **Full Product Description \*** | ≥ 10 chars; farmer, village, traditional process |
| ★ Ingredients | Product Details → **Ingredients / What's Inside \*** | ≥ 2 chars |
| ★ Origin | Product Details → **Village / Town Origin \***, **State Origin \*** | Defaults from vendor; confirm |
| Shelf life | Product Details → **Shelf Life (in days)** | 7–1095 (default 180) |
| Photos & Timeline | Photos & Videos + **From First Rain to Life** | Follow the [`product-image-generator`](../product-image-generator/SKILL.md) skill: prepare a coordinated **4–5 photo set** (1 Main Hero + 4 Timeline Stage WebPs `< 150 KB`, `1200×900` 4:3) with the official **First Rain Farms logo watermark** composited bottom-right via `sharp` (`public/brand/logos/logo-horizontal-light.webp`, never AI-drawn) so the same cohesive village story powers both the gallery and Stages 01–04. Uploads automatically keep descriptive R2 names (`products/<slug>/<slug>-hero-1-<hex>.webp`, `<slug>-timeline-1-<hex>.webp`) instead of raw UUIDs. |
| Seasonal Window | Stock & Inventory → **Seasonal Harvest Product** | Optional for limited-season crops (e.g. mangoes, tamarind): set Season Label, Start Date, End Date, and optional Pre-Season Notice. |
| ★ Selling price | Price → **Selling Price (₹) \*** | > 0, entered in rupees (server stores paise) |
| ★ MRP | Price → **Original Price / MRP (₹) \*** | ≥ selling price |
| ★ GST | Price → **GST Tax Rate \*** | 0 / 5 / 12 / 18 % only |
| ★ HSN | Price → **HSN Tax Code \*** | 4–8 digits; see guide's HSN cheat sheet; confirm unusual items with the user |
| Pack size | Variant label (default "500 g Pack") | e.g. "250 g Kraft Pouch" |
| ★ SKU | Stock & Inventory → **Product Code (SKU) \*** | `A-Z 0-9 . _ -`; **Auto** button generates one |
| Opening stock | **Starting Stock Quantity \*** | Integer ≥ 0; use actual stock for a live listing |
| Harvest batch | **Harvest Batch Code**, **Harvest / Packed Date**, **Best Before Date** | Code auto-fills if blank; Best Before after harvest |
| Weights, packaging, shipping profile | Delivery & Shipping | Net/gross g (10–50000); Glass Jar / PET / Pouch / Tin / Box |
| Export | **Ship Internationally (Weekly Friday Export Batch)** | Only if user confirms eligibility; intl min shippable days 60–90 |
| Publish intent | Publish panel | Default **Save as Draft** |

**Brand guardrails:** Copy must connect the product to village farmers, traditional food knowledge, and authentic sourcing. Never invent sourcing or add claims such as *organic*, *A2*, *medicinal*, *chemical-free*, or *export-certified* without verified proof — ask first.

If only the name and category are known, stop and return an **unsaved proposal** listing the missing information.

## 5. Fill the Editor in the Browser

Open `/admin/products/create`. Layout: left section nav (**General, Product Details, Photos & Videos, Price, Stock & Inventory, Delivery & Shipping**, plus optional sections), right sidebar (**Publish**, **Organization**, completion checklist).

- Set **Product Category** and **Village Producer** in the right-hand **Organization** panel first (changing the vendor may reset origin defaults).
- Fields are located by visible label/placeholder (few `name` attributes). Inputs are React-controlled: prefer real typing/selection. If setting values via JavaScript, use the native value setter and dispatch `input`/`change` events.
- Typing the Product Name auto-generates the SKU in create mode — re-check SKU after editing the pack label.
- Before saving, confirm the checklist ticks: name & story, category & origin, main photo, price & MRP, SKU.

## 6. Save, Verify, Report

1. Click **Save as Draft** by default. Use **Submit for Approval** when requested; use **Publish Product Live** only with `products:approve`, explicit user confirmation, and a verified eligible producer with real stock.
2. Success redirects to `/admin/products/<id>` (vendors: `/vendor/products/<id>/edit`). On failure a red banner and field errors appear — fix and retry; after two failed attempts, report the error.
3. Verify the saved page: title, category, vendor, price/MRP, GST/HSN, SKU, stock/batch, status. If published, open the storefront page before reporting it as visible.
4. Report: product name, category path, vendor, SKU, admin URL, actual status (proposed / draft / pending review / published), and any category or vendor you created.
