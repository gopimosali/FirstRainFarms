# Module 10: Dashboards & Three-Console Operations Architecture

First Rain Farms implements a cohesive, enterprise-grade **three-console operations platform** built around a shared, Vercel/AWS-inspired full-width application shell (`src/components/console/ConsoleShell.tsx`) with collapsible left sidebar (`224px` ↔ `64px` icon rail), sticky `48px` breadcrumb bar, role-based permission filtering, and **strictly dedicated routes for every create, edit, and detail workflow** (zero modal-based CRUD).

---

## 1. Admin Console (`/(admin)/admin`)

Platform-wide administration and business oversight (requires internal non-vendor staff permissions):

| Domain | Dedicated Routes | Required Permission | Capabilities |
| :--- | :--- | :--- | :--- |
| **Overview** | `/admin` | `orders:read` | Gross & Net Sales, Pending UPI Payments, Ready to Ship, Catalog counts, Active Villages, FEFO Inventory Alerts, Top-Selling Products, Recent Orders. |
| **Catalog — Products** | `/admin/products`, `/admin/products/create`, `/admin/products/[id]`, `/admin/products/[id]/edit`, `/admin/products/[id]/variants/create` | `products:read` / `products:write` / `products:approve` | Search, category/vendor/status filters, pagination, bulk publish/reject/archive, full-page Product Editor with inline Media Library picker, variant management, and FEFO harvest batch stock control. |
| **Catalog — Categories** | `/admin/categories`, `/admin/categories/create`, `/admin/categories/[id]/edit` | `products:read` / `products:write` | Parent/subcategory hierarchy, URL slugs, sort order, product counts, storefront visibility. |
| **Media Library** | `/admin/media` | `products:read` / `products:write` | Centralized reusable assets (Cloudflare R2 quarantine drag-and-drop multi-upload + local curated WebP catalog), alt-text metadata, search, and **Used vs. Unused Media** detection with product links. |
| **Sales & Orders** | `/admin/orders`, `/admin/orders/[id]` | `orders:read` / `orders:fulfill` / `orders:refund` | Queue tabs, search/destination filters, dedicated Order Detail workspace with immutable line-item & GST snapshots, Manual UPI UTR verification (`MANUAL:<UTR>`), Manual Courier Dispatch AWB, Mark Delivered, Refunds, Printable Statutory Invoices, Audit Timeline & 1-click WhatsApp updates. |
| **Returns & Claims** | `/admin/returns`, `/admin/returns/[id]` | `orders:read` / `claims:resolve` | Breakage/leakage claims queue + dedicated Claim Resolution workspace (fault attribution, wallet credit, replacement, refund, reject). |
| **Payments & Invoices** | `/admin/payments` | `orders:read` | Statutory GST / Zero-Rated Export invoices, Credit Notes, reconciliation references, and refund history. |
| **Vendors** | `/admin/vendors`, `/admin/vendors/create`, `/admin/vendors/[id]` | `vendors:manage` / `payouts:execute` | Village producer onboarding, FSSAI expiry & auto-gating, commission & fulfillment mode settings, product/sub-order visibility, append-only ledger statement, and `FOR UPDATE`-locked UTR payout settlement. |
| **Customers** | `/admin/customers`, `/admin/customers/[id]` | `orders:read` | Customer directory, phone-only & Google accounts, lifetime paid spend, order history, and First Rain Wallet ledger. |
| **Inventory & Batches** | `/admin/inventory` | `products:read` / `inventory:adjust` | Cross-catalog FEFO batch monitor (`All`, `Low Stock ≤10`, `Expiring ≤30d`), atomic stock adjustments, and append-only `inventory_movements` trail. |
| **Marketing & Reviews** | `/admin/marketing`, `/admin/marketing/create` | `promotions:manage` | Coupon & promotion creation with atomic usage caps, pause/activate toggles, and verified-buyer review moderation (`PENDING` → `PUBLISHED`/`HIDDEN`). |
| **Reports & Analytics** | `/admin/reports`, `GET /api/admin/reports/export` | `reports:view` | Gross/Net sales, AOV, GST HSN Table-12 summary, vendor sales/commission performance, top products, and RFC-4180 CSV downloads (`orders` & `gst`). |
| **Staff & Permissions** | `/admin/staff`, `/admin/staff/invite`, `/admin/staff/[id]` | `users:manage` | Invite-only Google OAuth onboarding across 10 role templates, dedicated **Granular Permission Matrix** (`permission_user`), account suspension, and instant session revocation. |
| **Audit Logs & Settings** | `/admin/audit`, `/admin/settings` | `audit:read` / `vendors:manage` | Immutable privileged activity trail + live UPI/Bank/WhatsApp storefront settings (`storefront_settings`). |

---

## 2. Vendor Console (`/(vendor)/vendor`)

Strictly isolated by `requireVendorScope(...)` (`WHERE vendor_id = session.user.vendorId`) on every query and mutation — vendors can never read or alter another vendor's data:

- **Dashboard (`/vendor`):** Net Paid Earnings, Payable Ledger Balance, Pending Fulfillment, Product counts, and Quick Pack Queue.
- **Products (`/vendor/products`, `/vendor/products/create`, `/vendor/products/[id]/edit`):** Dedicated product submission (always enters `PENDING_REVIEW` for staff moderation) and editing.
- **Media Library (`/vendor/media`):** Vendor-scoped asset uploads and reuse across products.
- **Orders (`/vendor/orders`, `/vendor/orders/[id]`):** Vendor sub-orders, FEFO batch packing lists, and permitted `PACKING` → `READY_TO_SHIP` status transitions.
- **Earnings & Statements (`/vendor/payouts`):** Double-entry ledger history and settled UTR payout batches.
- **Farm Profile (`/vendor/profile`):** Contact details, read-only FSSAI compliance dates, and village origin story.

---

## 3. Internal Staff Operations Console (`/(staff)/staff`)

Focused exception-driven operations workspace for non-vendor internal staff, dynamically filtered by `permission_user`:

- **Operations Desk (`/staff`):** Unified inbox showing Pending Product Approvals, Orders Requiring Action, Open Support Claims, and Recent Ops Activity.
- **Catalog Moderation (`/staff/approvals`):** Dedicated review queue (`products:approve`) for vendor product submissions.
- **Order Fulfillment (`/staff/fulfillment`):** Active payment verification & dispatch queue (`orders:fulfill`).
- **Support & Claims (`/staff/support`):** Breakage & leakage resolution queue (`claims:resolve`).
