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
   - `src/app/api/*` — Better Auth (`/api/auth/[...all]`), checkout, shipping, webhooks, presigned R2 uploads, crons.
2. **Region & Supabase PostgreSQL:**
   - Target Vercel region `bom1` (Mumbai) talking to Supabase PostgreSQL (`ap-south-1` Mumbai) via Drizzle ORM.
   - Use Supabase **Supavisor Transaction Pooler** (`DATABASE_URL`, port `6543`, `prepare: false` in `postgres.js`) at runtime and `DIRECT_URL` (port `5432`) for `drizzle-kit` migrations only.
   - Enable default-deny RLS on all `public` tables so Supabase's public `anon` key cannot access tables directly.
   - Wrap multi-table writes in explicit `db.transaction(...)` blocks; never store binary blobs in PostgreSQL.
3. **Caching:**
   - Use Next.js ISR with `revalidateTag()` for `/`, `/collections/[slug]`, `/products/[slug]`, and `/batch/[batchCode]`.
   - Disable caching (`no-store`) for cart, checkout, PIN quotes, webhooks, `/vendor/*`, and `/admin/*`.
4. **Cloudflare R2 Media Uploads:**
   - Never route file uploads through Vercel serverless bodies. Issue presigned PUT URLs via `/api/uploads/presign`.
   - Product/campaign images → **public R2 bucket** (`firstrain-public` via `cdn.firstrainfarms.com`).
   - FSSAI docs, bank proofs, claim photos, payout statements, GST invoices → **private R2 bucket** (`firstrain-private`, read via 5-min signed GET URLs from `/api/uploads/signed-read`).
5. **Brand Design Tokens:**
   - Page background: `#F4EEE1` (Warm Cream)
   - Primary buttons, headers, Razorpay modal, footer: `#1E3F32` (Deep Forest Green)
   - Accents, harvest badges, hover states: `#A65A38` (Terracotta)
