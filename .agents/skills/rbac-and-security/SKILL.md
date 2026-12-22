---
name: rbac-and-security
description: Implement Better Auth database sessions on Supabase PostgreSQL, Phone OTP (WhatsApp-first + SMS fallback), Google OAuth + future social logins, Cloudflare Turnstile anti-abuse, invite-only elevation, PERMISSIONS & ROLE_TEMPLATES, permission_user table, vendor row scoping, and audit logging.
---

# Skill: RBAC, Better Auth & Security

## When to Use
Use whenever creating or modifying auth handlers, Phone OTP flows, OAuth callbacks, admin screens, vendor screens, Server Actions, or API routes.

## Rules
1. **Better Auth with Database Sessions (`HttpOnly` Cookies Only):**
   - Configure Better Auth with the Drizzle PostgreSQL adapter (`provider: 'pg'`) storing `users`, `accounts`, `sessions`, and `verifications` in Supabase PostgreSQL.
   - Keep all security tokens (`better-auth.session_token`, `frf_guest_cart`, `frf_guest_order`, OAuth/CSRF state) strictly in server-set **`HttpOnly; Secure; SameSite=Lax` cookies**—never expose them in `localStorage`, `sessionStorage`, Zustand, or URL query parameters.
   - Bypass cookie cache on `/admin/*` and `/vendor/*` so suspending a user or revoking `sessions` cuts access immediately across all devices.
2. **Phone OTP (Customer-Only) + Social Logins:**
   - Enable Better Auth's `phoneNumber` plugin for `CUSTOMER` sign-up/sign-in (`users.email` nullable, `phone_e164` normalized to `+91XXXXXXXXXX`). Mark any Better Auth synthetic temp email with `email_is_synthetic = TRUE` and **always check `isDeliverableEmail()`** before sending Resend emails so `*.internal` placeholders never bounce. Send OTP via Meta WhatsApp Cloud API first, with MSG91 SMS fallback after 30s.
   - Protect OTP send endpoints with **Cloudflare Turnstile** + Upstash Redis rate limits (1/30s per phone, 5/hr per phone, 10/hr per IP, 5-min TTL, 5 max attempts).
   - **Never allow Phone OTP (or future Instagram/Facebook/Apple) to access or elevate to Staff/Vendor accounts**—Google OAuth with verified email is mandatory for all Staff & Vendors (plus 2FA for `SUPER_ADMIN` / `FINANCE_STAFF` in Phase 2).
   - Auto-link prior guest `orders` matching a newly verified `phone_e164`. For guest `/order-success/[id]` polling, authorize via a signed `HttpOnly` `frf_guest_order` cookie and return non-PII status fields only.
3. **Single Permission Table (21 Granular Keys across 5 Domains):**
   - Define `PERMISSIONS` (`as const`), `PERMISSION_GROUPS`, and `ROLE_TEMPLATES` in `src/lib/auth/permissions.ts`.
   - Maintain strict least-privilege separation across domains:
     - Catalog & Media: `products:read`, `products:write`, `products:approve`, `categories:manage`, `media:manage`, `inventory:adjust`
     - Sales, Orders & Customers: `orders:read`, `orders:fulfill`, `payments:verify`, `orders:refund` *(step-up)*, `claims:resolve`, `shipping:manage`, `customers:read`
     - Vendors & Finance: `vendors:manage`, `payouts:execute` *(step-up)*, `reports:view`
     - Marketing & Reviews: `promotions:manage`, `reviews:moderate`
     - Access, Settings & Compliance: `settings:manage`, `users:manage` *(step-up)*, `audit:read`
   - Store granted keys in `permission_user (user_id, permission VARCHAR(80), assigned_by, assigned_at)`—never PostgreSQL `ENUM` or `roles`/`user_roles` tables.
   - Validate all submitted permission strings against `ALL_PERMISSIONS` before writing; sync founder accounts with `npm run admin:bootstrap -- <email>` whenever new permission keys are added.
4. **Defense in Depth:**
   - Call `await requirePermission(PERMISSIONS.X)` (or `requireAnyPermission([...])` for multi-scope pages) at the top of every Server Action, Server Component, and Route Handler. These are platform-only gates: they reject any user with a `vendor_id`, because vendors share keys such as `orders:read` with staff.
   - For vendor routes/actions, call `await requireVendorScope(PERMISSIONS.X)` and pass `vendorId` (FK-constrained on `users.vendor_id` → `vendors.id`) into every SQL `WHERE vendor_id = $1` clause. Never grant vendors `categories:manage`, `payments:verify`, `customers:read`, `settings:manage`, or `products:approve`.
5. **Self-Lockout Prevention & Invite-Only Elevation:**
   - Never allow an admin to remove `users:manage` from themselves or the last user holding `users:manage`.
   - Uninvited sign-ins always default to `CUSTOMER` (0 rows in `permission_user`). Match verified Google email against active `invitations` to assign templates and `vendor_id`.
6. **Audit Trail:** Insert an `audit_logs` row (`actor_user_id`, `action`, `entity_type`, `entity_id`, `before_json`, `after_json`) on every permission, vendor, FSSAI, price, refund, or payout change.
