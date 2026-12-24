---
name: first-rain-architecture
description: Core Next.js App Router modular monolith conventions, Supabase PostgreSQL + Drizzle Supavisor pooling, Cloudflare R2 public/private uploads, ISR caching, and First Rain Farms brand styling.
---

# Skill: First Rain Farms Architecture & UI Conventions

## When to Use
Use when scaffolding routes, layouts, database connections, media uploads, or storefront UI components.

## Rules
1. **Route Group Isolation:**
   - `src/app/(store)/*` — Public storefront & Customer Account.
   - `src/app/(vendor)/vendor/*` — Vendor Portal (strictly `vendor_id` scoped).
   - `src/app/(admin)/admin/*` — Admin & Internal Ops Console (permission-gated).
   - `src/app/api/*` — Better Auth (`/api/auth/[...all]`), checkout, shipping, webhooks, presigned R2 uploads, Inngest (`/api/inngest` for all async jobs & scheduled crons).
2. **Region, Supabase PostgreSQL & Backups:**
   - Target Vercel region `bom1` (Mumbai) talking to Supabase PostgreSQL (`ap-south-1` Mumbai) via Drizzle ORM.
   - Use Supabase **Supavisor Transaction Pooler** (`DATABASE_URL`, port `6543`) via **`pg` (`node-postgres`) + `drizzle-orm/node-postgres`** with `@vercel/functions` `attachDatabasePool` at runtime and `DIRECT_URL` (port `5432`) for `drizzle-kit` migrations and nightly encrypted `pg_dump` → private Cloudflare R2 backups only.
   - Enable default-deny RLS on all `public` tables so Supabase's public `anon` key cannot access tables directly.
   - Run all scheduled sweeps inside **Inngest Cron Functions** (`LIMIT 50` batching, retries, zero DB writes on no-op ticks)—keep `vercel.json` pinned to `{"regions": ["bom1"]}`.
   - Wrap multi-table writes in explicit `db.transaction(...)` blocks; never hold a DB transaction open across external HTTP calls; never store binary blobs in PostgreSQL.
3. **Caching:**
   - Use Next.js ISR with `revalidateTag()` for `/`, `/collections/[slug]`, `/products/[slug]`, and `/batch/[batchCode]`.
   - Disable caching (`no-store`) for cart, checkout, PIN quotes, webhooks, `/vendor/*`, and `/admin/*`.
4. **Cloudflare R2 Media Uploads:**
   - Never route file uploads through Vercel serverless bodies. Issue presigned PUT URLs via `/api/uploads/presign`.
   - Product/campaign images → **public R2 bucket** (`firstrain-public` via `cdn.firstrainfarms.com`).
   - FSSAI docs, bank proofs, claim photos, payout statements, GST invoices → **private R2 bucket** (`firstrain-private`, read via 5-min signed GET URLs from `/api/uploads/signed-read`).
5. **URL Query Params (`snake_case`), Storage Boundaries & Zustand:**
   - Put all public, shareable UI/filter state in **`snake_case` URL query parameters** validated via `nuqs` + Zod (`src/lib/url/`): e.g., `category_slug`, `min_price`, `max_price`, `is_trial_size`, `shipping_type`, `packaging_type`, `in_stock_only`, `sort_by`, `page`, `search_query`, `variant_sku`, `delivery_country`, `delivery_pincode`, `payment_status`, `fulfillment_status`. Emit canonical `<link>` tags on filtered collection pages to prevent SEO crawl bloat.
   - Keep all security/session tokens (`better-auth.session_token`, `frf_guest_cart`, `frf_guest_order`) strictly in **`HttpOnly; Secure; SameSite=Lax` cookies**—never in `localStorage` or URL params.
   - Keep Zustand (`src/stores/`) minimal and purpose-built: `useCartDrawerStore` (in-memory, synced with PostgreSQL `carts`), `useDeliveryContextStore` (selectively persisted to `localStorage` for non-sensitive country/PIN/currency prefs), and `useCheckoutStore` (strictly in-memory—never persisted). Never mirror RSC server data or URL filters in Zustand.
6. **Brand Design System & Differentiation (`docs/BRANDING.md`):**
   - **Brand North Star:** Don't make First Rain Farms look like just another online grocery store. Its differentiation must be the connection between village farmers, traditional food knowledge, authentic ingredients, and thoughtfully sourced products—consistently communicated across catalog, product pages, photography, and packaging.
   - **Tagline:** *"Life Grows Here, Naturally."*
   - **Colors:** Background `#F4EEE1` (Textured Cream), Primary `#1E3F32` (Deep Forest Green), Secondary `#A65A38` (Terracotta Brown), Accents `#6E8473` (Muted Sage Green) & `#C98A4B` (Golden Ochre).
   - **Typography (`next/font/google`):** `Libre Baskerville` (headings), `DM Sans` (body/UI), `Lora` (accents/editorial).
   - **Static Brand Assets:** Serve optimized logos from `public/brand/logos/` (`.webp` for web UI, `.png`/`.jpg` for Resend emails & GST PDF invoices), banners from `public/brand/banners/`, and favicons/PWA/OG from `public/`. Keep high-res print packaging files out of Git (store in Cloudflare R2 / design archive).
