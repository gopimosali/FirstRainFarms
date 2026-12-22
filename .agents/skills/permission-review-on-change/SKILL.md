---
name: permission-review-on-change
description: Mandatory RBAC permission and scope review checklist to run whenever adding new functionality or updating existing pages, Server Actions, API routes, console buttons, or settings in First Rain Farms. Prevents permission overloading, enforces least-privilege separation across Admin/Staff/Vendor consoles, and keeps ROLE_TEMPLATES, tests, live super-admin grants, and docs in sync.
---

# Skill: Permission Review on Every Feature & Change

## When to Use
**Always load and run this skill** whenever you:
- Add a new page, tab, modal/drawer, Server Action, or API route under `/admin`, `/vendor`, `/staff`, or `/api`
- Modify what an existing page, form, or action reads or mutates (especially financial data, PII, store settings, catalog taxonomy, media, or moderation controls)
- Add new buttons or bulk actions to an existing console component (e.g., `AdminOrderActions`, `ConsoleShell`, marketing/catalog tables)

Never ship a feature change without verifying whether existing permissions are too broad, too narrow, or mismatched for the new scope.

---

## Mandatory 5-Step Permission Review Workflow

### 1. Map Every New or Modified Capability
Before coding, list every capability your change introduces or alters:
- **Read scopes:** Does it expose customer PII (phone, email, address, wallet), financial ledgers, vendor data, or audit logs?
- **Write scopes:** Does it mutate catalog taxonomy, products, media, inventory, order payment status, fulfillment tracking, claims, promotions, reviews, settings, or staff access?
- **Audience boundaries:** Who should have access across `Admin`, `Internal Staff`, `Vendor`, and `Customer`?

### 2. Run the Permission-Overloading Test (Least Privilege)
For each capability, ask:
> *"If a lower-privilege staff member or vendor already holds the existing permission key, should they automatically gain this new capability?"*

If the answer is **No**, **do not overload the existing key**—create a dedicated `domain:action` key instead. Examples of overloading to avoid:
- Never put **Store Settings** (UPI/Bank details, announcement bar) under `vendors:manage` → use `settings:manage`.
- Never put **Manual Payment Verification** (`confirmManualOrderPayment`, `cancelUnpaidOrder`) under `orders:fulfill` → use `payments:verify` so warehouse packers cannot mark orders `PAID`.
- Never put **Global Storefront Categories** under `products:write` → use `categories:manage` so vendors cannot alter site-wide categories.
- Never put **Customer PII Directory** under `orders:read` → use `customers:read`.
- Never put **Review Moderation** under `promotions:manage` → use `reviews:moderate`.

### 3. Update `src/lib/auth/permissions.ts` (Single Source of Truth)
When adding or refining a permission key:
1. Add the key to `PERMISSIONS` (`as const`, lowercase `domain:verb`, `<= 80` chars; persisted in `permission_user` `VARCHAR(80)`—never PostgreSQL `ENUM`).
2. Add a human-readable label and description to the appropriate group in `PERMISSION_GROUPS` so `/admin/staff/[id]` displays it immediately.
3. Review **every** template in `ROLE_TEMPLATES` (`super_admin`, `administrator`, `catalog_manager`, `catalog_reviewer`, `order_manager`, `fulfillment_staff`, `customer_support`, `finance_manager`, `marketing_manager`, `vendor`, plus legacy aliases):
   - `super_admin` always receives `Object.values(PERMISSIONS)`.
   - Explicitly confirm `vendor` never receives global taxonomy, settings, payment verification, customer directory, or product approval keys.
   - Explicitly confirm `fulfillment_staff` never receives payment verification, refund, payout, or store settings keys.
4. Decide whether high-risk financial or RBAC mutations must be added to `STEP_UP_PERMISSIONS` in `src/lib/server/action-wrapper.ts`.

### 4. Enforce Defense in Depth (Server + Navigation + UI)
Verify all four layers match the exact same permission key(s):
1. **Server Components (Pages & Layouts):** Call `requirePermission(...)`, `requireAnyPermission([...])`, or `requireVendorScope(...)` at the top of every page.
2. **Server Actions & Route Handlers:** Use `executeGuardedMutation({ permission: ... })` or call `requirePermission` / `requireVendorScope` **before** Zod input validation so unauthenticated/unauthorized requests return `401`/`403` (never `400`). Log every privileged mutation to `audit_logs`.
3. **Console Navigation:** Update `src/lib/console/navigation.ts` (`requiredPermission` or `requiredAnyPermission`) so sidebar links match page guards exactly.
4. **Client UI Controls:** Pass explicit boolean capability flags from Server Components into Client Components (e.g., `canVerifyPayment`, `canFulfill`, `canRefund`, `canManagePromos`, `canModerateReviews`) so unauthorized buttons are hidden in addition to being server-blocked.
5. **Vendor Row Scoping:** Every `/vendor/*` query and mutation must filter by `WHERE vendor_id = session.user.vendorId`.

### 5. Sync Live Accounts, Automated Tests & Docs
Whenever `PERMISSIONS` or route guards change:
1. **Sync Live Super-Admin Grants:** Run `npm run admin:bootstrap -- <founder-email>` (or remind the operator to run it in production) so existing `super_admin` users receive any newly added `permission_user` rows immediately.
2. **Update Unit Tests:** Update `src/lib/auth/auth-security.test.ts` with the exact `ALL_PERMISSIONS.size` count and positive/negative least-privilege assertions for new keys across `super_admin`, `vendor`, and staff templates.
3. **Update Documentation:** Keep these files in sync in the same commit:
   - `docs/modules/02-auth-rbac-and-permissions.md` (`PERMISSIONS` list & role template matrix)
   - `docs/modules/10-dashboards-and-portals.md` (Admin/Vendor/Staff route-to-permission table)
   - `docs/modules/16-database-schema-and-api-contracts.md` (API endpoint auth/guard column)
   - `.agents/skills/rbac-and-security/SKILL.md` (if domains or key list changed)
   - `README.md` (if permission count or capabilities changed)
