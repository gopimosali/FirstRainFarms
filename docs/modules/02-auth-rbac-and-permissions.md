# Module 02: Authentication, Phone OTP, RBAC & Code-Driven Permissions

## 1. Authentication Strategy (Better Auth on Supabase PostgreSQL)

- **Library:** **Better Auth 1.7** (`better-auth`) with the **Drizzle PostgreSQL adapter** (`provider: 'pg'`), storing users, sessions, accounts (including nullable `password` column required by Better Auth 1.7), and OTP verifications directly in Supabase PostgreSQL (`public` schema).
- **Database-Backed Sessions (`storeSessionInDatabase: true`):** Even with Upstash Redis configured as `secondaryStorage` for distributed serverless rate limiting, `session.storeSessionInDatabase: true` and `cookieCache.enabled: false` ensure every session is persisted in Supabase `public.sessions` and verified live on every privileged request. Revoking a terminated employee or suspending a compromised vendor deletes their `sessions` rows (`/admin/staff/[id]`) and cuts access immediately across all devices.
- **Trusted Google Account Linking & Super-Admin Bootstrap:** `account.accountLinking: { enabled: true, trustedProviders: ['google'] }` seamlessly links Google OAuth to pre-bootstrapped founder/admin accounts created via `npm run admin:bootstrap -- <email>`.
- **No Passwords Required:** Passwordless sign-in eliminates credential stuffing and reset flows.

### Supported Sign-In Methods by Audience

| Method | Phase | Allowed Audience | Notes |
| :--- | :--- | :--- | :--- |
| **Phone OTP (WhatsApp-first + SMS fallback)** | **Phase 1** | `CUSTOMER` only | Ideal for Indian D2C buyers who don't want to use email. Uses Better Auth's `phoneNumber` plugin; primary OTP via Meta WhatsApp Cloud API (zero TRAI DLT wait, ~₹0.11–0.15/OTP) with MSG91/Fast2SMS SMS fallback after 30s. |
| **Google OAuth** | **Phase 1** | `CUSTOMER`, `VENDOR`, `ADMIN` / Staff | Mandatory for all staff and vendor accounts; optional 1-tap login for customers. |
| **Instagram / Facebook / Apple OAuth** | **Phase 3** | `CUSTOMER` only | Normalized `accounts` table (`provider_id`, `account_id`) supports adding social providers cleanly via Better Auth social / `genericOAuth` plugins. For providers that don't return email (e.g., Instagram), prompt for WhatsApp OTP phone verification at checkout. |
| **2FA (TOTP)** | **Phase 2** | `SUPER_ADMIN`, `FINANCE_STAFF` | Enabled via Better Auth's `twoFactor` plugin before executing vendor payouts or bulk refunds. |

### Phone-Only Customer Flow & Anti-Abuse Guardrails
1. **Optional Email & Better Auth Placeholder Guard:** `users.email` is nullable (`CHECK (email IS NOT NULL OR phone_e164 IS NOT NULL)`). Because Better Auth's `phoneNumber` plugin can populate a synthetic email (e.g., `919876543210@phone.firstrainfarms.internal`) via `getTempEmail`, set `users.email_is_synthetic = TRUE` on phone-only signups and **always check `isDeliverableEmail(user)`** (`email && !email_is_synthetic && !email.endsWith('.internal')`) before queuing Resend emails so bounce rates never harm domain reputation. Normalize all phone numbers to E.164 (`+91XXXXXXXXXX`).
2. **Recycled SIM Protection:** Indian telecoms recycle inactive SIM numbers after 90 days. **Never allow Phone OTP to elevate or sign into Staff or Vendor accounts**—privileged accounts always require verified Google OAuth.
3. **Anti-OTP-Pumping (Protect Messaging Spend):**
   - Require a valid **Cloudflare Turnstile** token before calling `/api/auth/phone-number/send-otp`.
   - Enforce Upstash Redis sliding-window rate limits: max **1 OTP / 30s** per phone, **5 OTPs / hour** per phone, **10 OTPs / hour** per IP.
   - OTP TTL = **5 minutes**; lock verification after **5 failed attempts**.
4. **Guest Checkout → Account Auto-Link:** Shoppers can check out as guests with name, phone, optional email, and address. When they later sign in via Phone OTP with the same verified `phone_e164`, backfill `orders.user_id` for their prior guest orders.
5. **Account Linking:** If a customer signs up with Phone OTP and later links Google (or vice versa), link into the same `users.id` via `accounts` rather than creating duplicate customer profiles.

---

## 2. Invite-Only Role Elevation

- Any new uninvited Google or Phone OTP sign-in defaults to a standard **`CUSTOMER`** (zero rows in `permission_user`, `vendor_id IS NULL`).
- Staff and vendors can **never** self-select elevated roles on the client.
- Admins create an invitation in `invitations` (`email`, `template_slug`, `vendor_id`, `expires_at`, `accepted_at`).
- On first **Google OAuth** sign-in (`email_verified = TRUE`), a Better Auth `databaseHooks.user.create.after` / sign-in hook matches the verified Google email against an active, unexpired invitation, attaches `vendor_id` (if vendor), copies the template's permissions into `permission_user`, sets `accepted_at = NOW()`, and logs an `audit_logs` entry.

---

## 3. Code-Defined Permissions & Role Templates

Permissions and role templates live in TypeScript (`as const`), eliminating `permissions`, `roles`, `role_permissions`, `user_roles`, and override tables. **Only one permission table (`permission_user`) exists in PostgreSQL.**

```ts
// src/lib/auth/permissions.ts (21 granular permissions across 5 domains)
export const PERMISSIONS = {
  // Catalog & Media
  PRODUCTS_READ: 'products:read',
  PRODUCTS_WRITE: 'products:write',
  PRODUCTS_APPROVE: 'products:approve',
  CATEGORIES_MANAGE: 'categories:manage',
  MEDIA_MANAGE: 'media:manage',
  INVENTORY_ADJUST: 'inventory:adjust',
  // Sales, Orders & Customers
  ORDERS_READ: 'orders:read',
  ORDERS_FULFILL: 'orders:fulfill',
  PAYMENTS_VERIFY: 'payments:verify',
  ORDERS_REFUND: 'orders:refund',
  CLAIMS_RESOLVE: 'claims:resolve',
  SHIPPING_MANAGE: 'shipping:manage',
  CUSTOMERS_READ: 'customers:read',
  // Vendors & Finance
  VENDORS_MANAGE: 'vendors:manage',
  PAYOUTS_EXECUTE: 'payouts:execute',
  REPORTS_VIEW: 'reports:view',
  // Marketing & Reviews
  PROMOTIONS_MANAGE: 'promotions:manage',
  REVIEWS_MODERATE: 'reviews:moderate',
  // Access, Settings & Compliance
  SETTINGS_MANAGE: 'settings:manage',
  USERS_MANAGE: 'users:manage',
  AUDIT_READ: 'audit:read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
export const ALL_PERMISSIONS = new Set<string>(Object.values(PERMISSIONS));
```

**10 Active Role Templates** in `src/lib/auth/permissions.ts` (`ROLE_TEMPLATES`) plus 5 grouped `PERMISSION_GROUPS` powering the dedicated **Granular Permission Matrix** at `/admin/staff/[id]`:
- `super_admin` (all **21** permissions — synced via `npm run admin:bootstrap -- <email>`)
- `administrator` (18 platform operations & store settings permissions — excludes step-up `payouts:execute`, `orders:refund`, `users:manage`)
- `catalog_manager` (`products:read`, `products:write`, `products:approve`, `categories:manage`, `media:manage`, `inventory:adjust`)
- `catalog_reviewer` (`products:read`, `products:approve`, `reviews:moderate`)
- `order_manager` (`products:read`, `orders:read`, `orders:fulfill`, `payments:verify`, `shipping:manage`, `claims:resolve`, `customers:read`)
- `fulfillment_staff` (`products:read`, `orders:read`, `orders:fulfill`, `inventory:adjust`, `shipping:manage` — explicitly cannot verify manual UPI payments or edit store settings)
- `customer_support` (`products:read`, `orders:read`, `claims:resolve`, `customers:read`, `reviews:moderate`)
- `finance_manager` (`orders:read`, `payments:verify`, `orders:refund`, `payouts:execute`, `reports:view`, `audit:read`)
- `marketing_manager` (`products:read`, `media:manage`, `promotions:manage`, `reviews:moderate`, `reports:view`)
- `vendor` (strictly `vendor_id`-scoped: `products:read`, `products:write`, `media:manage`, `orders:read`, `orders:fulfill` — explicitly excluded from `categories:manage`, `payments:verify`, `customers:read`, `settings:manage`, and `products:approve`)

*(Legacy aliases `catalog_staff`, `ops_staff`, `finance_staff`, `support` are retained for backward compatibility.)*

---

## 4. Database Schema (PostgreSQL / Supabase + Better Auth)

```sql
CREATE TABLE users (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email                  TEXT UNIQUE NULL,
  email_verified         BOOLEAN NOT NULL DEFAULT FALSE,
  email_is_synthetic     BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE for Better Auth phone-only temp emails
  phone_e164             VARCHAR(20) UNIQUE NULL,
  phone_number_verified  BOOLEAN NOT NULL DEFAULT FALSE,
  name                   VARCHAR(150) NOT NULL,
  image                  TEXT NULL,
  vendor_id              UUID NULL, -- Non-null scopes user to a single vendor
  status                 TEXT NOT NULL DEFAULT 'ACTIVE'
                           CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  marketing_opt_in       BOOLEAN NOT NULL DEFAULT FALSE,
  two_factor_enabled     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_user_contact CHECK (email IS NOT NULL OR phone_e164 IS NOT NULL)
);

-- Better Auth OAuth / linked social accounts ('google', 'instagram', 'facebook', 'apple')
CREATE TABLE accounts (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_id              VARCHAR(40) NOT NULL,
  account_id               VARCHAR(150) NOT NULL,
  access_token             TEXT NULL,
  refresh_token            TEXT NULL,
  id_token                 TEXT NULL,
  access_token_expires_at  TIMESTAMPTZ NULL,
  refresh_token_expires_at TIMESTAMPTZ NULL,
  scope                    TEXT NULL,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider_id, account_id)
);

-- Better Auth DB-backed sessions (immediate revocation on DELETE)
CREATE TABLE sessions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token       VARCHAR(255) UNIQUE NOT NULL,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL,
  ip_address  VARCHAR(64) NULL,
  user_agent  TEXT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Better Auth verification tokens & Phone OTP codes (hashed/short-lived)
CREATE TABLE verifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier  TEXT NOT NULL, -- e.g. '+919876543210' or email
  value       TEXT NOT NULL, -- OTP hash / verification token
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE invitations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email            TEXT NOT NULL,
  template_slug    VARCHAR(50) NOT NULL,
  permissions_json JSONB NULL, -- Optional customized permission list (falls back to ROLE_TEMPLATES[template_slug])
  vendor_id        UUID NULL,
  invited_by       UUID NOT NULL REFERENCES users(id),
  expires_at       TIMESTAMPTZ NOT NULL,
  accepted_at      TIMESTAMPTZ NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Single source of truth for runtime permissions (VARCHAR, never PG ENUM)
CREATE TABLE permission_user (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission  VARCHAR(80) NOT NULL,
  assigned_by UUID NULL REFERENCES users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, permission)
);

CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_invitations_email_open ON invitations(LOWER(email)) WHERE accepted_at IS NULL;

-- Added in Drizzle migration after `vendors` table creation (breaks users <-> vendors DDL cycle):
ALTER TABLE users
  ADD CONSTRAINT fk_users_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id);
ALTER TABLE invitations
  ADD CONSTRAINT fk_invitations_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id);
```

---

### Browser Security Storage Rules (Strict Cookie vs. `localStorage` vs. URL Separation)
- **`HttpOnly; Secure; SameSite=Lax` Cookies ONLY:** All security-sensitive tokens—Better Auth `better-auth.session_token`, anonymous server-cart cookie `frf_guest_cart`, guest status-polling cookie `frf_guest_order`, and OAuth/CSRF state cookies—must be **server-set `HttpOnly` cookies** (invisible to `document.cookie`, immune to XSS token theft).
- **`localStorage` (Non-Sensitive UX Only):** Never store auth tokens, JWTs, OTPs, session IDs, or PII (`phone_e164`, `email`, addresses) in `localStorage` or `sessionStorage`. Restrict `localStorage` strictly to non-sensitive preferences (`destination_country_code`, `delivery_pincode`, `presentment_currency`, dismissed banners).
- **URL Query Params (`snake_case`, Public Only):** Never pass auth tokens, session IDs, guest order tokens, OTPs, or PII in URL query strings (which leak via browser history, server access logs, and `Referer` headers).

---

## 6. Runtime Guards & Defense in Depth

Never rely on `middleware.ts` alone. Enforce both **permission** and **row scope** inside every Server Component, Server Action, and Route Handler (bypassing cookie cache so revocations take effect immediately).

Vendor accounts share keys such as `products:read`, `products:write`, `media:manage`, `orders:read`, and `orders:fulfill` with staff, so a key alone never grants platform-wide access. `requirePermission` / `requireAnyPermission` are **platform-only** gates that reject any user with a `vendor_id`; `requireVendorScope` is the **vendor-only** gate. `executeGuardedMutation` applies the same split (`requireVendor: true` → vendor-only, otherwise platform-only), and route handlers that check `permissions.has(...)` directly must also exclude vendors:

```ts
export async function requirePermission(required: Permission) {
  const session = await getFreshSessionWithPermissions();
  if (!session) throw new Error('UNAUTHORIZED');
  if (!session.permissions.has(required)) throw new Error('FORBIDDEN');
  if (session.user.vendorId) throw new Error('FORBIDDEN'); // platform-only
  return session;
}

export async function requireVendorScope(required: Permission) {
  const session = await getFreshSessionWithPermissions();
  if (!session) throw new Error('UNAUTHORIZED');
  if (!session.permissions.has(required)) throw new Error('FORBIDDEN');
  if (!session.user.vendorId) throw new Error('VENDOR_SCOPE_REQUIRED');
  return { session, vendorId: session.user.vendorId };
}
```

### Admin UI & Guardrails
- **Template Picker + Granular Checkboxes:** Selecting a template in `/(admin)/admin/staff/[id]` pre-checks its permissions; admins can check/uncheck any single permission before saving directly to `permission_user`.
- **Write Validation:** Reject any permission string not present in `ALL_PERMISSIONS`.
- **Self-Lockout Guard:** Prevent an admin from removing `users:manage` from themselves (or from the last remaining user holding `users:manage`).
- **Force Session Revocation:** Suspending a user or changing sensitive permissions deletes their active rows from `sessions`.
- **Audit Every Change:** Log `actor_user_id`, `target_user_id`, added permissions, and removed permissions to `audit_logs`.
