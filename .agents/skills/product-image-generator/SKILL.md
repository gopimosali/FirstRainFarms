---
name: product-image-generator
description: Use when generating, optimizing, watermarking, naming, or organizing First Rain Farms product photography. Enforces a full 4-5 image natural documentary set per product (1 Main Hero + 4 Timeline Stages for "From First Rain to Life"), mandatory official First Rain Farms logo watermark composited via sharp, <150 KB 1200x900 WebP conversion, descriptive product-name + action/timeline filenames (never raw UUIDs), 3-wide batching with strict 429 quota stop rules, and tracker sync.
---

# Skill: Product Image Generator (Gallery + 4-Stage Timeline)

Never generate only a single main photo for a First Rain Farms product unless the user explicitly overrides this rule. Every product needs a **coordinated 5-photo documentary set** (minimum 4) so the **product gallery** and the **4-stage "From First Rain to Life" timeline** tell one authentic village harvest story.

References: [Brand Identity & Claim Guardrails](../../../docs/BRANDING.md) · [Catalog Onboarding Tracker](../../../docs/catalog-onboarding-tracker.json) · [Mobile-First Storefront Skill](../mobile-first-storefront/SKILL.md)

---

## 1. Mandatory 5-Photo Set Structure (Gallery + Timeline)

Generate all **5 photos** per product in a cohesive `4:3` landscape documentary style (same warm early-morning rural Telangana village lighting and color grading across all 5 frames):

| # | Local Filename | R2 Key Pattern (auto-named on upload) | Role (Gallery + Timeline) | What the Photo Must Show |
|---|---|---|---|---|
| 1 | `1-<slug>-hero.webp` | `products/<slug>/<slug>-hero-1-<8hex>.webp` | **Main Hero** (Shop Grid + PDP #1) | Product beautifully presented on a weathered teakwood village veranda table in soft early-morning side daylight; folded unbleached cream linen, hand-carved wooden bowl / terracotta plate / unlabelled clear glass jar or cork bottle; rural village courtyard softly blurred behind. |
| 2 | `2-<slug>-timeline-1-farm.webp` | `products/<slug>/<slug>-timeline-1-<8hex>.webp` | **Gallery #2 + Timeline Stage 01 (Village Farm / Origin)** | Authentic Telangana village farm, orchard, or red-soil harvest plot at golden morning light; crops/trees/plants in the field or village farmer hands harvesting naturally. |
| 3 | `3-<slug>-timeline-2-craft.webp` | `products/<slug>/<slug>-timeline-2-<8hex>.webp` | **Gallery #3 + Timeline Stage 02 (Traditional Craft / Preparation)** | Traditional village processing: sun-drying on woven cotton cloth or charpoy, bamboo winnowing (*chata*), wooden cold-press (*ghani*), slow bilona churning, open-pan cane boiling, or sun-curing in ceramic *barnis*. |
| 4 | `4-<slug>-timeline-3-batch.webp` | `products/<slug>/<slug>-timeline-3-<8hex>.webp` | **Gallery #4 + Timeline Stage 03 (Fresh Small-Batch Quality)** | Documentary close-up of the finished small batch: freshly stone-milled powder, spiced pickle curing in oil, golden unfiltered oil settling, or hand-sorted whole harvest lot highlighting natural color and texture. |
| 5 | `5-<slug>-timeline-4-pack.webp` | `products/<slug>/<slug>-timeline-4-<8hex>.webp` | **Gallery #5 + Timeline Stage 04 (Village Packing & Dispatch)** | Product neatly packed for delivery in honest, unlabelled food-grade kraft stand-up pouch, clear glass jar with lid, or ventilated corrugated harvest box with protective cushioning on a rustic village packing table. |

*(For fresh Made-to-Order produce like Drumsticks or Mangoes, adapt Stage 02 to "Picked Fresh at Maturity" and Stage 03 to "Hand-Sorted & Graded by Weight".)*

---

## 2. Visual, Watermark & Brand Guardrails (NEVER Violate)

1. **Zero AI-rendered text or third-party branding during generation:** Strictly instruct the image generator: **NO printed labels, NO stickers, NO text, NO brand logos, NO third-party watermarks, NO barcode tags, NO supermarket plastic wrappers.** Never ask AI to draw the First Rain Farms logo (AI distorts typography and emblems).
2. **Mandatory Official First Rain Farms Logo Watermark (Post-Processed via `sharp`):** Every finished product image (Hero + all 4 Timeline Stages) MUST have the real First Rain Farms logo from `public/brand/logos/` composited in the **bottom-right corner** (`24 px` inset on `1200×900`) during WebP optimization:
   - **Default lockup:** `public/brand/logos/logo-horizontal-light.webp` resized to `196 px` wide, placed over a soft translucent cream pill (`rgba(244, 238, 225, 0.82)`, `10 px × 14 px` padding, rounded corners) so `#1E3F32` forest text stays crisp over dark wood and sunlit fields alike.
   - **Compact alternative:** `public/brand/logos/logo-circular-icon.webp` (`84×84 px`, ~85% opacity) when a circular emblem seal is preferred.
   - Always keep the center 70% product subject unobstructed.
3. **No unverified claim cues:** Never depict "Organic Certified", "A2", "Lab Tested", or "Export Certified" badges/seals unless verified proof exists.
4. **First Rain Farms aesthetic:** Ground every scene in warm earthy village tones (`#F4EEE1` cream linen, `#1E3F32` deep foliage, `#A65A38` terracotta/red soil, `#C98A4B` warm morning sun), natural 50mm documentary photography, authentic textures—never sterile white-background studio grocery shots.

---

## 3. Generation Concurrency & Quota Safety Rules

1. **Wave size = 3 parallel `image-generator` subagents max.** Running 5+ simultaneously triggers `HTTP 503 UNAVAILABLE` capacity errors. For one 5-photo product, run **Wave A (3 images: Hero + Stage 01 + Stage 02)**, then **Wave B (2 images: Stage 03 + Stage 04)**.
2. **Strict `HTTP 429 RESOURCE_EXHAUSTED` rule:** Include in every `image-generator` prompt:
   > *"If quota/capacity is exhausted, do NOT retry — report the exact error verbatim."*
   If any subagent returns `429 RESOURCE_EXHAUSTED`, **stop spawning new image subagents immediately**, convert everything generated so far, update `docs/catalog-onboarding-tracker.json`, and report the exact reset countdown to the user.

---

## 4. Watermarking, WebP Optimization & Output Folder Rules

1. Save optimized, watermarked outputs in `~/Downloads/<product-slug>/` (never commit temporary raw `.jpg` or generated photos into the Git workspace).
2. Resize every generated image using `sharp` to **`1200×900` (4:3, `fit: "cover"`)**, composite the official **First Rain Farms** logo badge (`public/brand/logos/logo-horizontal-light.webp`) at bottom-right (`24 px` inset), and encode to `.webp` stepping `quality` down from `82` by `4` until file size is **`<= 148 KB`** (meeting the `< 150 KB` 4G mobile-first budget):

```js
const sharp = require('sharp');

const LOGO_PATH = 'public/brand/logos/logo-horizontal-light.webp';

async function buildWatermarkBadge() {
  const logoBuf = await sharp(LOGO_PATH).resize({ width: 196 }).png().toBuffer();
  const meta = await sharp(logoBuf).metadata();
  const padX = 14;
  const padY = 10;
  const pillW = (meta.width || 196) + padX * 2;
  const pillH = (meta.height || 49) + padY * 2;

  const pillSvg = Buffer.from(
    `<svg width="${pillW}" height="${pillH}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0.5" y="0.5" width="${pillW - 1}" height="${pillH - 1}" rx="12" ry="12"
            fill="#F4EEE1" fill-opacity="0.82" stroke="#1E3F32" stroke-opacity="0.18" stroke-width="1" />
    </svg>`,
  );

  const badge = await sharp(pillSvg)
    .composite([{ input: logoBuf, left: padX, top: padY }])
    .png()
    .toBuffer();

  return { badge, width: pillW, height: pillH };
}

async function optimizeAndWatermark(srcPath, badgeInfo) {
  const base = sharp(srcPath).resize(1200, 900, { fit: 'cover' }).composite([
    {
      input: badgeInfo.badge,
      left: 1200 - badgeInfo.width - 24,
      top: 900 - badgeInfo.height - 24,
    },
  ]);

  let q = 82;
  let buf;
  while (q >= 50) {
    buf = await base.clone().webp({ quality: q }).toBuffer();
    if (buf.length <= 148000) break;
    q -= 4;
  }
  return buf;
}
```

---

## 5. Descriptive R2 Filenames & Admin Upload Wiring

First Rain Farms' upload pipeline (`src/lib/storage/r2.ts` + `/api/uploads/presign` + `/api/uploads/verify`) preserves descriptive filenames instead of converting catalog photos to raw UUIDs:

- **Main Gallery uploads** in the Product Editor automatically pass `product_slug` + `asset_action` (`hero-1`, `photo-2`, `photo-3`, `photo-4`, `photo-5`) → stored at `products/<product-slug>/<product-slug>-hero-1-<8hex>.webp`, etc.
- **Direct Timeline Stage uploads** (via **Upload Stage Photo** on Stages 01–04 in *From First Rain to Life*) automatically pass `product_slug` + `asset_action` (`timeline-1`..`timeline-4`) → stored at `products/<product-slug>/<product-slug>-timeline-1-<8hex>.webp`, etc.
- **Bulk uploads in `/admin/media`** pass `original_filename` → stored at `products/<sanitized-filename>-<8hex>.webp`.
- **Privacy rule:** Customer `review_photo`, `claim_photo`, and `vendor_kyc` uploads always remain random UUIDs so personal filenames never leak.

### Wiring into the Product Editor
1. Upload Photo 1 (`1-<slug>-hero.webp`) first so it becomes **Main Photo** (`hero-1`), followed by Photos 2–5 (or upload Photos 2–5 directly on Timeline Stages 01–04 via **Upload Stage Photo** and also pick them in the gallery so both gallery and timeline share all 5 images).
2. In **"From First Rain to Life — Timeline Photos & Story"**, map:
   - **Stage 01** → `2-<slug>-timeline-1-farm.webp`
   - **Stage 02** → `3-<slug>-timeline-2-craft.webp`
   - **Stage 03** → `4-<slug>-timeline-3-batch.webp`
   - **Stage 04** → `5-<slug>-timeline-4-pack.webp`
3. If browser automation cannot directly read `~/Downloads` due to workspace sandbox boundaries, deliver the ready `~/Downloads/<product-slug>/` folder with clickable `file://` links so the operator can drag-and-drop in seconds.

---

## 6. Tracker Sync (`docs/catalog-onboarding-tracker.json`)

After every wave, update `docs/catalog-onboarding-tracker.json` with:
- `images_status` (`UPLOADED`, `GENERATED_IN_DOWNLOADS`, `PARTIAL_IN_DOWNLOADS`, or `NEEDED`)
- `local_images_dir`, `local_image_files`, `target_images_count: 5`, `remaining_images_to_generate`
- Updated `summary` counts and `image_quota_note` (including exact reset time if quota was hit).
