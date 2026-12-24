import fs from 'node:fs';
import path from 'node:path';
import { desc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';

export const MEDIA_META_SETTINGS_KEY = 'media_library_meta';

const DEFAULT_CDN_BASE = 'https://cdn.firstrainfarms.com';

const CURATED_R2_BRAND_ASSETS: Array<{ key: string; altText: string }> = [
  { key: 'story/village-monsoon-clouds.webp', altText: 'First monsoon clouds over village farmland' },
  { key: 'story/village-lane-harvest.webp', altText: 'Village harvest baskets and lane at morning' },
  { key: 'story/traditional-craft-preparation.webp', altText: 'Traditional village craft preparation' },
  { key: 'story/nature-goodness-harvest.webp', altText: 'Natural farm harvest gathering' },
  { key: 'story/village-bullock-cart-sunrise.webp', altText: 'Village sunrise with harvest bullock cart' },
  { key: 'banners/hero-banner.webp', altText: 'First Rain Farms hero banner' },
  { key: 'banners/about-us-banner.webp', altText: 'First Rain Farms village farmland banner' },
  { key: 'banners/category-ghee-oils-spices.webp', altText: 'Ghee, cold-pressed oils, and spices banner' },
  { key: 'banners/category-millets-produce-pickles.webp', altText: 'Millets, fresh produce, and pickles banner' },
];

export interface MediaLibraryAsset {
  id: string;
  url: string;
  filename: string;
  source: 'LOCAL_PUBLIC' | 'R2_UPLOAD';
  mimeType: string;
  sizeBytes: number | null;
  status: string;
  altText: string;
  usedByProducts: Array<{ id: string; title: string }>;
  createdAtIso: string;
}

interface MediaMetaRecord {
  alt_text?: string;
  dimensions?: string;
}

function scanLocalPublicDir(subDir: string): Array<{ url: string; filename: string; sizeBytes: number; mtimeIso: string }> {
  const fullDir = path.join(process.cwd(), 'public', subDir);
  if (!fs.existsSync(fullDir)) return [];
  const results: Array<{ url: string; filename: string; sizeBytes: number; mtimeIso: string }> = [];

  function walk(dir: string, relPrefix: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const rel = `${relPrefix}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(abs, rel);
      } else if (/\.(webp|jpg|jpeg|png)$/i.test(entry.name)) {
        const stat = fs.statSync(abs);
        results.push({
          url: `/${rel}`,
          filename: entry.name,
          sizeBytes: stat.size,
          mtimeIso: stat.mtime.toISOString(),
        });
      }
    }
  }

  walk(fullDir, subDir);
  return results;
}

export async function getCentralMediaLibrary(opts?: {
  vendorId?: string | null;
  includeUsage?: boolean;
}): Promise<MediaLibraryAsset[]> {
  const db = getDb();
  const cdnBase = (process.env.R2_PUBLIC_CDN_URL ?? '').replace(/\/$/, '');
  const includeUsage = opts?.includeUsage !== false;

  const [uploadRows, productRows, variantRows, [metaRow]] = await Promise.all([
    opts?.vendorId
      ? db
          .select()
          .from(schema.uploads)
          .where(eq(schema.uploads.vendorId, opts.vendorId))
          .orderBy(desc(schema.uploads.createdAt))
          .limit(200)
      : db.select().from(schema.uploads).orderBy(desc(schema.uploads.createdAt)).limit(200),
    includeUsage
      ? db
          .select({
            id: schema.products.id,
            title: schema.products.title,
            imageUrlsJson: schema.products.imageUrlsJson,
          })
          .from(schema.products)
      : Promise.resolve([]),
    includeUsage
      ? db
          .select({
            productId: schema.productVariants.productId,
            imageUrl: schema.productVariants.imageUrl,
          })
          .from(schema.productVariants)
      : Promise.resolve([]),
    db
      .select({ valueJson: schema.storefrontSettings.valueJson })
      .from(schema.storefrontSettings)
      .where(eq(schema.storefrontSettings.key, MEDIA_META_SETTINGS_KEY))
      .limit(1),
  ]);

  const metaMap = (metaRow?.valueJson ?? {}) as Record<string, MediaMetaRecord>;
  const productTitleMap = new Map(productRows.map((p) => [p.id, p.title]));
  const usageByUrl = new Map<string, Map<string, string>>();

  function trackUsage(url: string | null | undefined, productId: string) {
    if (!url) return;
    const title = productTitleMap.get(productId);
    if (!title) return;
    let map = usageByUrl.get(url);
    if (!map) {
      map = new Map();
      usageByUrl.set(url, map);
    }
    map.set(productId, title);
  }

  for (const p of productRows) {
    for (const u of p.imageUrlsJson ?? []) {
      trackUsage(u, p.id);
    }
  }
  for (const v of variantRows) {
    trackUsage(v.imageUrl, v.productId);
  }

  const assets: MediaLibraryAsset[] = [];
  const seenUrls = new Set<string>();

  for (const row of uploadRows) {
    const key = row.publicKey ?? row.quarantineKey;
    const url = key.startsWith('http') || key.startsWith('/') ? key : cdnBase ? `${cdnBase}/${key}` : `/${key}`;
    seenUrls.add(url);
    const meta = metaMap[url];
    const usedMap = usageByUrl.get(url);
    assets.push({
      id: row.id,
      url,
      filename: path.basename(key),
      source: 'R2_UPLOAD',
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      status: row.status,
      altText: meta?.alt_text ?? '',
      usedByProducts: usedMap
        ? Array.from(usedMap.entries()).map(([id, title]) => ({ id, title }))
        : [],
      createdAtIso: row.createdAt.toISOString(),
    });
  }

  // Include curated R2 brand story & banner assets plus remaining local public logos
  if (!opts?.vendorId) {
    const resolvedCdnBase = cdnBase || DEFAULT_CDN_BASE;
    for (const item of CURATED_R2_BRAND_ASSETS) {
      const url = `${resolvedCdnBase}/${item.key}`;
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      const meta = metaMap[url];
      const usedMap = usageByUrl.get(url);
      assets.push({
        id: `cdn:${item.key}`,
        url,
        filename: path.basename(item.key),
        source: 'R2_UPLOAD',
        mimeType: 'image/webp',
        sizeBytes: null,
        status: 'PUBLISHED',
        altText: meta?.alt_text || item.altText,
        usedByProducts: usedMap
          ? Array.from(usedMap.entries()).map(([id, title]) => ({ id, title }))
          : [],
        createdAtIso: '2026-12-22T00:00:00.000Z',
      });
    }

    const localFiles = [...scanLocalPublicDir('products'), ...scanLocalPublicDir('brand')];
    for (const f of localFiles) {
      if (seenUrls.has(f.url)) continue;
      seenUrls.add(f.url);
      const ext = path.extname(f.filename).toLowerCase();
      const mime =
        ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : 'image/jpeg';
      const meta = metaMap[f.url];
      const usedMap = usageByUrl.get(f.url);
      assets.push({
        id: `local:${f.url}`,
        url: f.url,
        filename: f.filename,
        source: 'LOCAL_PUBLIC',
        mimeType: mime,
        sizeBytes: f.sizeBytes,
        status: 'PUBLISHED',
        altText: meta?.alt_text ?? '',
        usedByProducts: usedMap
          ? Array.from(usedMap.entries()).map(([id, title]) => ({ id, title }))
          : [],
        createdAtIso: f.mtimeIso,
      });
    }
  }

  return assets;
}
