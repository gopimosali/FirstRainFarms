# Module 10: Dashboards & Portal Screen Maps

All dashboards follow Shopify's **exception-driven** philosophy: surface urgent action queues first, vanity charts second.

---

## 1. Admin & Internal Ops Console (`/(admin)/admin`)

The Admin Console uses a **Vercel / AWS Console–inspired full-width two-column shell** (`src/components/admin/AdminConsoleShell.tsx`):
- **Collapsible Left Navigation Sidebar (`224px` expanded / `64px` icon rail on desktop, slide-over drawer on mobile):** Compact Deep Forest Green (`#1E3F32`) rail with active Golden Ochre (`#C98A4B`) highlights, grouped into **Operations** and **Configuration**, plus the signed-in admin identity and quick links to the Storefront & Account.
- **Sticky `48px` Console Utility Bar + Full-Width Main Workspace:** Edge-to-edge warm ivory workspace (`#FAF8F3`, zero narrow `max-w` boxing) with live breadcrumbs, sidebar collapse toggle, and tight console padding so wide order queues, packing lists, and catalog tables use the full viewport width.

Every screen enforces `requirePermission(...)` server-side against live PostgreSQL Better Auth sessions (`public.sessions` + `permission_user`):

| Screen | Status | Required Permission | Primary Queues & Actions |
| :--- | :---: | :--- | :--- |
| **Command Center** (`/admin`) | **Live** | `reports:view` | Paid GMV, Active Villages, Open Claims, Pending Outbox Events, plus Day-1 shortcut pills for *Pending UPI Verification*, *Ready to Ship*, and *UPI/Bank Settings*. |
| **Orders & Fulfillment** (`/admin/orders`) | **Live** | `orders:read` / `orders:fulfill` / `orders:refund` | Filter tabs (`?queue=pending_payment \| to_ship \| shipped \| delivered \| all`), immutable packing lists (SKU + Batch Code), customer-submitted UTR badges, **Confirm Paid** (unique `MANUAL:<UTR>`, atomic FEFO stock commit & gap-free GST invoice), **Cancel Unpaid**, **Ship Manually** (Courier, AWB #, Tracking URL, cost → `shipments`), **Mark Delivered**, **Printable Statutory GST Invoice** (`/api/admin/orders/[id]/invoice`), **Refunds** (step-up auth gated), and **1-click WhatsApp customer updates**. |
| **Catalog & Stock** (`/admin/catalog`) | **Live** | `products:write` / `products:approve` / `inventory:adjust` | **Add New Farm Product** (creates product + initial variant + initial harvest batch atomically), inline **Variant MRP / Sale Price & Active** editor, **Harvest Batch Stock Adjustments** (`+ / -` logged to `inventory_movements`), **Add Fresh Harvest Batch**, and Approve/Archive controls. |
| **Vendors & Payouts** (`/admin/vendors`) | **Live** | `vendors:manage` | Producer directory, FSSAI expiry status, commission & fulfillment mode visibility (UTR payout batch execution UI in Phase 2). |
| **Payment & Settings** (`/admin/settings`) | **Live** | `vendors:manage` | Configure live UPI ID (VPA), Payee Name, Bank Account/IFSC, WhatsApp Support #, Support Email, and Payment Note stored in `storefront_settings` (`manual_payment_and_support`); displays active Gateway & Dispatch mode status. |
| **Staff & Invites** (`/admin/staff`) | **Live** | `users:manage` | Invite staff/vendors via verified Google OAuth email, assign role templates (`super_admin`, `ops_staff`, `catalog_staff`, `finance_staff`, `support`, `vendor`) & view active invitations. |
| **Audit Logs** (`/admin/audit`) | **Live** | `audit:read` | Immutable chronological trail of every privileged admin mutation (`actor`, `action`, `entity`, `before -> after`, IP address). |
| **Shipping, Claims & Campaigns** (`/admin/shipping`, `/admin/claims`, `/admin/campaigns`) | **Planned (Phase 2)** | `shipping:manage` / `claims:resolve` / `promotions:manage` | Bulk Shiprocket label print & NDR queue, customer photo-proof claim resolution UI, and scheduled seasonal campaign builder. |

---

## 2. Vendor Portal (`/(vendor)/vendor`)

Strictly row-scoped by `WHERE vendor_id = session.user.vendorId` on every query:
- **Pack & Dispatch Queue (`/vendor`):** Shows only `PAID` + `UNFULFILLED` sub-orders for the logged-in producer with pack-by deadlines and harvest batch codes.
- **Products & Harvest Batches (Phase 2):** Submit new products for review, log new harvest batches (batch code, harvest date, expiry, lab report PDF to R2, quantity), view low-stock & `<30`-day expiry alerts.
- **Earnings & Statements (Phase 2):** Accrued (pending 48h window) vs. Payable balance, TCS/TDS/commission breakdown, settled payout history with UTRs.

---

## 3. Customer Account (`/(store)/account`)

Accessible via **Phone OTP (WhatsApp/SMS)** or **Google OAuth**:
- **Admin / Vendor Console Shortcuts:** Staff and vendor users automatically see a direct **Admin Console** or **Vendor Portal** button at the top of `/account`.
- **First Rain Wallet:** Live append-only store credit balance (`SUM(amount_paise)` across all `customer_wallet_entries`).
- **Order History & Tracking:** Click any order to open `/order-success/[id]` (or use public `/track` with Order # + mobile number) to view payment status, submit a manual UPI UTR, or check live courier AWB tracking.
