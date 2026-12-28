# First Rain Farms — Brand Guidelines & Asset Guide

- **Brand Name:** First Rain Farms
- **Website:** https://FirstRainFarms.com
- **Tagline:** *Life Grows Here, Naturally.*
- **Business Model:** Direct-from-village-to-consumer Indian food and farming brand connecting village farmers directly with customers without unnecessary middlemen.
- **Core Products:** Pure cultured cow ghee, cold-pressed groundnut and natural oils, sun-dried spices (e.g., turmeric powder), grains and millets, fresh fruits and vegetables, homemade pickles, and traditional village-produced foods.

---

## 1. Color Palette

| Role | Name | Hex | RGB | Suggested Usage |
| :--- | :--- | :--- | :--- | :--- |
| **Background** | Textured Cream | `#F4EEE1` | `rgb(244, 238, 225)` | Labels, cards, website backgrounds, paper surfaces |
| **Primary** | Deep Forest Green | `#1E3F32` | `rgb(30, 63, 50)` | Primary text, headings, buttons, Razorpay modal, dark headers/footers |
| **Secondary** | Terracotta Brown | `#A65A38` | `rgb(166, 90, 56)` | Subheadings, dividers, harvest/sale badges, hover states, illustrations |
| **Accent** | Muted Sage Green | `#6E8473` | `rgb(110, 132, 115)` | Botanical accents, foliage, subtle UI highlights |
| **Accent** | Golden Ochre | `#C98A4B` | `rgb(201, 138, 75)` | Warm highlights, dark-mode logo accents, grain/oil motifs |

### CSS Variables (Ready for Website)

```css
:root {
  --frf-cream: #F4EEE1;
  --frf-forest: #1E3F32;
  --frf-terracotta: #A65A38;
  --frf-sage: #6E8473;
  --frf-ochre: #C98A4B;

  --font-heading: 'Libre Baskerville', Georgia, serif;
  --font-body: 'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-accent: 'Lora', Georgia, serif;
}
```

---

## 2. Typography

- **Heading Font:** `Libre Baskerville` (serif) — Brand wordmark, page titles, product headings
- **Body Font:** `DM Sans` (sans-serif) — Taglines, descriptions, navigation, UI labels
- **Accent Font:** `Lora` (serif) — Product names, URLs (`FirstRainFarms.com`), button labels, editorial callouts

### Next.js (`next/font/google`) or HTML Import

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Libre+Baskerville:wght@400;700&family=Lora:wght@400;600&display=swap" rel="stylesheet">
```

---

## 3. Logo System & Usage Rules

Web-optimized assets live in `public/brand/logos/` (both `.webp` for storefront UI and lightweight `.png`/`.jpg` for emails & GST PDF invoices):

1. **Primary Stacked Logo (`/brand/logos/logo-primary-stacked.webp` · `.png`)**
   - Vintage rain clouds, farmland, village hut, palm trees, stacked wordmark, and *"Life Grows Here, Naturally."* tagline.
   - **Use on:** Product packaging, homepage hero sections (220–320 px wide), website footers (150–200 px wide), About Us pages, thank-you cards, and printed collateral.
2. **Horizontal Header Logo — Light (`/brand/logos/logo-horizontal-light.webp` · `.png`)**
   - Compact rain cloud icon over farmland curves with *"FIRST RAIN FARMS"* wordmark (no tagline).
   - **Use on:** Top website navigation bars (40–60 px tall) on white or `#F4EEE1` backgrounds, Resend email headers, GST/Export PDF invoices, and checkout pages.
3. **Horizontal Header Logo — Dark (`/brand/logos/logo-horizontal-dark.webp` · `.jpg`)**
   - Inverted cream and ochre lockup on Deep Forest Green (`#1E3F32`).
   - **Use on:** Dark navigation bars and dark website footers.
4. **Circular Icon Mark (`/brand/logos/logo-circular-icon.webp` · `.png`)**
   - Minimal rain cloud with three raindrops over sweeping farmland curves and sage sprouts inside a textured cream circle.
   - **Use on:** Social media profile pictures, circular badges, QR batch traceability header seals, and compact square image watermarks.

### Product Image Watermark Standard (Mandatory on Every Product Photo)

Every product photograph (both the **Main Hero** and all **4 Timeline Stage** images) MUST carry an official **First Rain Farms** logo watermark before upload to Cloudflare R2:

- **Source Asset (Never AI-Rendered):** Always composite the real brand asset from `public/brand/logos/` programmatically (e.g., with `sharp`) during WebP optimization—never ask an AI image generator to draw text or logos.
- **Recommended Watermark Lockup:** `public/brand/logos/logo-horizontal-light.webp` resized to `196 px` wide inside a soft translucent cream pill (`rgba(244, 238, 225, 0.82)`, `10 px` vertical / `14 px` horizontal padding, `999 px` or `12 px` rounded corners) so the Deep Forest `#1E3F32` wordmark and rain-cloud emblem stay legible over both dark teakwood and bright village daylight.
- **Compact Seal Option:** `public/brand/logos/logo-circular-icon.webp` (`84×84 px` at `85%` opacity) when an icon-only corner seal is preferred.
- **Placement & Clearance:** Bottom-right corner with `24 px` inset on `1200×900` (4:3) product photos; never cover the center subject or overlap product labels/jars.
- **Size Budget:** Composite the watermark **before** final WebP compression so the finished watermarked file still stays **`<= 148 KB`** (`< 150 KB` 4G mobile budget).

---

## 4. Favicon, PWA & Social Preview Setup

All icon files and `manifest.json` are pre-placed in `public/`:

```html
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.json">
<meta name="theme-color" content="#1E3F32">
<meta property="og:image" content="https://FirstRainFarms.com/og-social-preview.jpg">
```

---

## 5. Visual Style Guidelines & Copy Rules

### Brand North Star
> **Don't make First Rain Farms look like just another online grocery store.** Its differentiation should be the connection between **village farmers**, **traditional food knowledge**, **authentic ingredients**, and **thoughtfully sourced products**. Your catalog, product pages, photography, and packaging should consistently communicate that story.

- Build storefront storytelling around three brand pillars: **Traditional Foods**, **Farm Harvest**, and **Nature's Goodness**.
- Avoid unsubstantiated claims (*organic*, *A2*, *medicinal*, *chemical-free*, *export-certified*) unless verified certifications/lab reports back the product.

### Do
- Use hand-drawn vintage line-art illustrations of monsoon rain clouds, village huts, palm trees, and rolling farmland.
- Pair classic serif display typography (`Libre Baskerville` / `Lora`) with clean, readable sans-serif (`DM Sans`) body and label text.
- Keep compositions clean, warm, and uncluttered on textured cream (`#F4EEE1`) or kraft-paper surfaces.
- Include the tagline **"Life Grows Here, Naturally."** and **`FirstRainFarms.com`** on product labels and promotional assets.

### Don't
- Avoid tech-sounding, overly glossy, or neon visual treatments.
- Avoid crowded layouts or artificial stock-photo props that detract from the rustic village feel.

### Brand Voice
- **Tone:** Natural, earthy, calm, warm, and trustworthy.
- **Tagline Usage:** Use **"Life Grows Here, Naturally."** consistently across logos, labels, banners, and headers.

---

## 6. Asset Inventory (Git vs. Cloudflare R2 / Print Archive)

### Committed in `public/` (Web-Optimized, ~1.6 MB Total)
- **Root Icons & Manifest:** `favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png`, `pwa-icon-192x192.png`, `pwa-icon-512x512.png`, `manifest.json`, `og-social-preview.jpg` (1200×630)
- **Logos (`public/brand/logos/`):** `logo-primary-stacked`, `logo-horizontal-light`, `logo-horizontal-dark`, `logo-circular-icon` (WebP + PNG/JPG)
- **Storefront Banners (`public/brand/banners/`):** `hero-banner.webp`, `about-us-banner.webp`, `category-ghee-oils-spices.webp`, `category-millets-produce-pickles.webp`

### Stored Outside Git (Cloudflare R2 / Master Print Archive — `first-rain-farms-brand-kit-v2.zip`)
High-resolution master logos and print-ready packaging files are intentionally excluded from Git to keep the repository fast:
- `packaging-and-print/label-cow-ghee-500ml.jpg`
- `packaging-and-print/label-turmeric-powder-250g.jpg`
- `packaging-and-print/label-groundnut-oil-1l.jpg`
- `packaging-and-print/label-mango-pickle-300g.jpg`
- `packaging-and-print/label-foxtail-millets-500g.jpg`
- `packaging-and-print/insert-thank-you-card.jpg`
- `packaging-and-print/sticker-shipping-box-seal.png`
- `packaging-and-print/label-shipping-box-fragile.jpg`
