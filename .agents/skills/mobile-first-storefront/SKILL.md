---
name: mobile-first-storefront
description: Enforce mobile-first UX, 360px-412px Android baseline layouts, 44px touch targets, thumb-zone CTAs, sticky mobile buy bars, 4G-friendly LCP/WebP media budgets, and mobile-ready Vendor Portal workflows across First Rain Farms.
---

# Skill: Mobile-First Storefront & Responsive Design

## When to Use
Use whenever creating or modifying any storefront page (`src/app/(store)/*`), storefront component (`src/components/store/*`), checkout flow, QR batch traceability page, or Vendor Portal screen (`src/app/(vendor)/*`).

## Core Reality
80–85% of Indian D2C shoppers arrive on **360px–412px Android phones** via Instagram Reels or WhatsApp links on 4G networks, and village producers manage orders primarily on mobile phones. **Design for 375px first, then enhance upward (`sm:` → `md:` → `lg:`).**

## Mandatory Rules
1. **Mobile-First CSS & Breakpoints:**
   - Write all Tailwind base classes for **360px–430px single-column mobile first**; only introduce multi-column grids (`sm:grid-cols-2`, `lg:grid-cols-12`) at larger breakpoints.
   - Zero horizontal overflow (`overflow-x-hidden` must never mask broken layouts—keep chips/tabs horizontally scrollable with `-mx-4 px-4 overflow-x-auto` or clean wrapping).
2. **Thumb-Zone Ergonomics & Touch Targets:**
   - Minimum **44×44px** tap targets on all buttons, variant chips, filter pills, quantity steppers, and cart controls.
   - Keep primary conversion CTAs inside the lower thumb zone on mobile:
     - **PDP (`/products/[slug]`):** Always render a fixed bottom sticky buy bar (`price + Add to Basket`) on mobile (`lg:hidden`) with matching bottom padding (`pb-24 lg:pb-0`) so content is never obscured.
     - **Cart & Filters:** Use full-height slide-over drawers / bottom sheets on mobile rather than cramped inline sidebars.
3. **4G Indian Network Performance Budget:**
   - Serve only optimized WebP/AVIF assets (`hero` ≤ 150 KB, product thumbnails ≤ 60 KB, OG cards ≤ 100 KB for reliable WhatsApp previews).
   - Prioritize LCP hero image (`priority`), lazy-load below-the-fold product cards and R2-hosted farm story `<video>` reels. **Never embed heavy third-party Instagram/TikTok iframes.**
4. **High-Trust Mobile Commerce Patterns:**
   - Keep sticky headers compact (≤ 56–64px nav bar + slim announcement bar) so hero/product photos appear above the fold on 375×667 screens.
   - Place the **Active FEFO Harvest Batch Card** (`batch_code`, village origin, harvest date, expiry) and **PIN / Country Serviceability Check** prominently on mobile PDPs.
   - Provide **1-tap WhatsApp Share** on PDPs and QR batch pages, and **1-tap Phone OTP (WhatsApp-first)** + PIN auto-fill (`city`/`state`) on mobile `/checkout` using proper `inputMode="numeric"` / `autoComplete="tel"` / `autoComplete="postal-code"` attributes.
5. **Mobile-First Vendor Portal (`/(vendor)/vendor`):**
   - Village producers inspect orders and log harvest batches on phones: use large card-based action queues (huge *"Print Packing Slip"* / *"Mark Ready"* / *"Log Harvest Batch"* camera-upload buttons) instead of wide desktop-only data tables on mobile.
6. **Visual Verification Gate:**
   - Always test new or modified storefront/vendor pages at both **mobile (`390×844`)** and **desktop (`1440×900`)** viewports before shipping.
