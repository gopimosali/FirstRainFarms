# Module 10: Dashboards & Portal Screen Maps

All dashboards follow Shopify's **exception-driven** philosophy: surface urgent action queues first, vanity charts second.

---

## 1. Admin & Internal Ops Console (`/(admin)/admin`)

Sidebar modules render dynamically from the logged-in user's `permission_user` keys (every screen enforces `requirePermission(...)` server-side with fresh Better Auth DB sessions):

| Screen | Required Permission | Primary Queues & Actions |
| :--- | :--- | :--- |
| **Command Center** (`/admin`) | Any admin perm | Unfulfilled paid orders, pending vendor/product approvals, NDR/pickup delays (>24h), open breakage claims, `<30`-day expiring batches, expiring/expired FSSAI alerts, unpaid vendor payouts, late-payment refund alerts. |
| **Orders** (`/admin/orders`) | `orders:read` | Expandable parent → `vendor_orders`, payment/fulfillment/claim pills, Razorpay ID, issue partial/full refund (`orders:refund`), download GST invoice/Credit Note (5-min signed R2 URL), resend WhatsApp/email receipt. |
| **Shipping & NDR** (`/admin/shipping`) | `shipping:manage` | Bulk Shiprocket label print, manifests, **NDR Reattempt/RTO queue**, pickup-delay >24h alerts, **Weekly International Export Batches** (cutoff countdown, lock batch, Commercial Invoices, bulk ShiprocketX/DHL manifest), shipping cost vs. fee margin view. |
| **Catalog & Batches** (`/admin/catalog`) | `products:read` | Vendor approval queue (`products:approve`), variant/HSN/GST editor, FEFO batch table, batch recall button, bundles manager. |
| **Vendors** (`/admin/vendors`) | `vendors:manage` | Onboarding approvals, FSSAI expiry & auto-gate status, commission % & tax model (`MARKETPLACE_ECO` vs. `PRINCIPAL_INVENTORY`) editor, bank verification gate, suspend/activate toggle. |
| **Claims** (`/admin/claims`) | `claims:resolve` | Customer leakage/breakage photo viewer (5-min signed R2 URLs), fault attribution (`VENDOR`/`COURIER`/`HUB`), one-click **Replace**, **Wallet Credit**, or **Razorpay Refund**. |
| **Finance** (`/admin/finance`) | `reports:view` / `payouts:execute` | GST HSN pack export, TCS/TDS summary, Razorpay reconciliation mismatches & `PAID_REFUND_REQUIRED` alerts, create weekly vendor payout batches & record UTRs (2FA-gated in Phase 2). |
| **Campaigns & Promos** (`/admin/campaigns`) | `promotions:manage` | Scheduled seasonal landing pages, coupon codes, atomic usage limits, platform vs. vendor funding. |
| **Staff & Access** (`/admin/staff`) | `users:manage` | Invite staff/vendors (Google OAuth email invites), role template picker + granular permission checkboxes, force-revoke active Better Auth DB sessions. |
| **Audit Logs** (`/admin/audit-logs`) | `audit:read` | Filterable timeline of every privileged mutation (`actor`, `action`, `old -> new`). |

---

## 2. Vendor Portal (`/(vendor)/vendor`)

Strictly row-scoped by `WHERE vendor_id = session.user.vendorId` on every query:
- **Pack & Dispatch Queue (`/vendor/orders`):** Shows only `PAID` + `UNFULFILLED` sub-orders with pack-by deadlines (respecting perishable cutoffs), packing slip PDF (hiding prices when `is_gift = TRUE`), and *"Mark Ready / Print Label"* actions.
- **Products & Harvest Batches (`/vendor/products`):** Submit new products for review, log new harvest batches (batch code, harvest date, expiry, lab report PDF to R2, quantity), view low-stock & `<30`-day expiry alerts.
- **Earnings & Statements (`/vendor/payouts`):** Accrued (pending 48h window) vs. Payable balance, TCS/TDS/commission breakdown, settled payout history with UTRs and downloadable PDF statements.
- **Farm Profile (`/vendor/profile`):** Edit village story, upload FSSAI renewal to private R2, update bank/UPI details (automatically sets `bank_verified = FALSE` until admin re-verification).

---

## 3. Customer Account (`/(store)/account`)

Accessible via **Phone OTP (WhatsApp/SMS)**, **Google OAuth**, or future social logins:
- **Orders & Split Tracking (`/account/orders`):** Per-shipment progress bar (*Batched for Weekly Export → Packed → Shipped → Out for Delivery → Delivered*), weekly export dispatch countdown & batch code for overseas buyers, courier tracking link, downloadable GST or Export Invoice (5-min signed R2 URL, works even for phone-only accounts without email).
- **One-Click Reorder:** Re-adds previous staple items (ghee, oils, spices) to cart with live price/stock/FEFO check.
- **Report Breakage / Leakage:** Photo upload directly to private R2 within 48h of delivery.
- **First Rain Wallet (`/account/wallet`):** Store credit balance and append-only transaction history.
- **Saved Addresses (`/account/addresses`):** Multiple saved `customer_addresses` with PIN serviceability indicators.
- **Linked Sign-In Methods (`/account/security`):** Link optional email/Google to a phone-only account (or verify phone on a Google account).
