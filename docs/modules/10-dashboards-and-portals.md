# Module 10: Dashboards & Three-Console Operations Architecture

First Rain Farms implements a cohesive, enterprise-grade **three-console operations platform** built around a shared, Vercel/Stripe-inspired full-width application shell (`src/components/console/ConsoleShell.tsx`) featuring a **crisp white left sidebar** (`bg-white`, `border-stone-200`, `224px` ↔ `64px` collapsible icon rail) with official brand logo assets (`logo-horizontal-light.webp` expanded + `logo-circular-icon.webp` collapsed), warm cream (`#F4EEE1`) active pills with terracotta (`#A65A38`) icons, sticky `48px` breadcrumb bar, role-based permission filtering (21 granular permissions), and **strictly dedicated routes for every create, edit, and detail workflow** (zero modal-based CRUD).

---

## 1. Admin Console (`/(admin)/admin`)

Platform-wide administration and business oversight (requires internal non-vendor staff permissions):

| Domain | Dedicated Routes | Required Permission | Capabilities |
| :--- | :--- | :--- | :--- |
| **Overview** | `/admin` | Any admin read/manage permission | Gross & Net Sales, Pending Payments, Ready to Ship, Catalog counts, Active Villages, FEFO Inventory Alerts, Top-Selling Products, Recent Orders. |
| **Catalog — Products** | `/admin/products`, `/admin/products/create`, `/admin/products/[id]`, `/admin/products/[id]/edit`, `/admin/products/[id]/variants/create` | `products:read` / `products:write` / `products:approve` | Search, category/vendor/status filters, pagination, bulk publish/reject/archive, WordPress-inspired 3-column Product Editor (`ProductEditorWorkspace`) with inline Media Library picker, variation builder, and FEFO harvest batch stock control. |
| **Catalog — Categories** | `/admin/categories`, `/admin/categories/create`, `/admin/categories/[id]/edit` | `products:read` / `categories:manage` | Parent/subcategory hierarchy, URL slugs, sort order, product counts, storefront visibility. |
| **Media Library** | `/admin/media` | `products:read` / `media:manage` | Centralized reusable assets (Cloudflare R2 quarantine drag-and-drop multi-upload + local curated WebP catalog), alt-text metadata, search, and **Used vs. Unused Media** detection with product links. |
| **Sales & Orders** | `/admin/orders`, `/admin/orders/[id]` | `orders:read` / `payments:verify` / `orders:fulfill` / `orders:refund` | Queue tabs, search/destination filters, dedicated Order Detail workspace with immutable line-item & GST snapshots, Cancel Unpaid Order (`payments:verify`), Manual Courier Dispatch AWB & Mark Delivered (`orders:fulfill`), Refunds (`orders:refund` + step-up), Printable Statutory Invoices, Audit Timeline & 1-click WhatsApp updates. |
| **Returns & Claims** | `/admin/returns`, `/admin/returns/[id]` | `orders:read` or `claims:resolve` | Breakage/leakage claims queue + dedicated Claim Resolution workspace (fault attribution, wallet credit, replacement, refund, reject). |
| **Payments & Invoices** | `/admin/payments` | `payments:verify` | Statutory GST / Zero-Rated Export invoices, Credit Notes, Razorpay payment references, and refund history. |
| **Vendors** | `/admin/vendors`, `/admin/vendors/create`, `/admin/vendors/[id]` | `vendors:manage` / `payouts:execute` | Village producer onboarding & full profile editing (business/contact info, village/district/state GST code sync, **Pickup PIN Code** powering Auto-Origin shipping, optional producer FSSAI info, tax model/GSTIN, commission & fulfillment mode), product/sub-order visibility, append-only ledger statement, and `FOR UPDATE`-locked UTR payout settlement. |
| **Delivery Zones & Distance Slabs** | `/admin/shipping` | `shipping:manage` | Interactive map PIN radius finder (PIN, village, or lat/lng), assign PIN zones to **Manual (Farmer / Local Rider)** or **Shiprocket**, per-zone origin points, **Auto-Origin from Vendor `pickupPincode`** (`MANUAL_ONLY` / `ALL` / `OFF`), and configurable km-based distance slabs (`domestic_shipping_rules`). |
| **Customers** | `/admin/customers`, `/admin/customers/[id]` | `customers:read` | Customer directory, phone-only & Google accounts, lifetime paid spend, order history, and First Rain Wallet ledger. |
| **Seasonal Product Interest** | `/admin/seasonal-interest`, `GET /api/admin/seasonal-interest/export`, `POST /api/admin/seasonal-interest/notify` | `customers:read` (view & CSV export) / `promotions:manage` (notify waiting buyers) | View customer full names and emails requesting early notice on upcoming or resting seasonal harvests, filter by product/status, download CSV, and send harvest-open alert emails (logged to `audit_logs`). |
| **Inventory & Batches** | `/admin/inventory` | `products:read` / `inventory:adjust` | Cross-catalog FEFO batch monitor (`All`, `Low Stock ≤10`, `Expiring ≤30d`), atomic stock adjustments, and append-only `inventory_movements` trail. |
| **Marketing & Coupons** | `/admin/marketing`, `/admin/marketing/create` | `promotions:manage` / `reviews:moderate` | Coupon & promotion creation with atomic usage caps & toggles (`promotions:manage`) and quick link to Customer Reviews moderation. |
| **Customer Reviews Moderation** | `/admin/reviews` | `reviews:moderate` | Dedicated moderation workbench with pending count badge, status/rating/search filters, quarantined buyer photo previews (promoted to public CDN on publish), internal notes, publish/hide controls, and audit logging. |
| **Reports & Analytics** | `/admin/reports`, `GET /api/admin/reports/export` | `reports:view` | Gross/Net sales, AOV, GST HSN Table-12 summary, vendor sales/commission performance, top products, and RFC-4180 CSV downloads (`orders` & `gst`). |
| **Team & Access** | `/admin/staff`, `/admin/staff/invite`, `/admin/staff/[id]` | `users:manage` (+ Step-Up) | Invite-only Google onboarding with interactive `RolePermissionPicker` (pick a starting role to auto-populate all 5 grouped permission sets, check/uncheck individual permissions, vendor safety lock, custom `permissions_json` persistence), account suspension, and instant session revocation. |
| **Audit Logs & Store Settings** | `/admin/audit`, `/admin/settings` | `audit:read` / `settings:manage` | Immutable privileged activity trail + live **Storefront Announcement Bar** (`storefront_announcement_bar` toggle, copy, optional safe link), Razorpay checkout toggle & support contacts (`manual_payment_and_support`), and platform FSSAI compliance settings. |
| **Internal User Guide** | `/admin/guide` | Any platform staff permission (`requireAnyPermission(ALL_PERMISSIONS)`) | Live web reader synced directly from `docs/` (`STAFF_OPERATIONS_GUIDE.md`, `DEVELOPER_GUIDE.md`, `PRODUCT_ONBOARDING_GUIDE.md`, `BRANDING.md`, and all 17 `docs/modules/*` specs) with full-text search, TOC, and strict allowlist loading. |

---

## 2. Vendor Console (`/(vendor)/vendor`)

Strictly isolated by `requireVendorScope(...)` (`WHERE vendor_id = session.user.vendorId`) on every query and mutation — vendors can never read or alter another vendor's data (granted `products:read`, `products:write`, `media:manage`, `orders:read`, `orders:fulfill` only):

- **Dashboard (`/vendor`):** Net Paid Earnings, Payable Ledger Balance, Pending Fulfillment, Product counts, and Quick Pack Queue.
- **Products (`/vendor/products`, `/vendor/products/create`, `/vendor/products/[id]/edit`):** WordPress-inspired 3-column Product Editor (always submits to `PENDING_REVIEW` for staff moderation).
- **Media Library (`/vendor/media`):** Vendor-scoped asset uploads (`media:manage`) and reuse across products.
- **Customer Reviews (`/vendor/reviews`):** View published verified-buyer reviews on own products (`products:read`) and publish or update farm producer replies (`products:write`); vendors can never hide or moderate reviews.
- **Orders (`/vendor/orders`, `/vendor/orders/[id]`):** Vendor sub-orders, FEFO batch packing lists, and permitted `PACKING` → `READY_TO_SHIP` status transitions.
- **Earnings & Statements (`/vendor/payouts`):** Double-entry ledger history and settled UTR payout batches.
- **Farm Profile (`/vendor/profile`):** Contact details, read-only FSSAI compliance dates, and village origin story.

---

## 3. Internal Staff Operations Console (`/(staff)/staff`)

Focused exception-driven operations workspace for non-vendor internal staff, dynamically filtered by `permission_user`:

- **Operations Desk (`/staff`):** Unified inbox showing Pending Product Approvals, Orders Requiring Action, Open Support Claims, and Recent Ops Activity.
- **Catalog Moderation (`/staff/approvals`):** Dedicated review queue (`products:approve`) for vendor product submissions.
- **Order Fulfillment (`/staff/fulfillment`):** Active dispatch queue (`orders:fulfill`).
- **Support & Claims (`/staff/support`):** Breakage & leakage resolution queue (`claims:resolve`).
