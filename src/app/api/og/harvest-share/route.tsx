import fs from 'node:fs/promises';
import path from 'node:path';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { ImageResponse } from 'next/og';
import { NextResponse } from 'next/server';
import sharp from 'sharp';
import {
  buildTrackedShareUrl,
  DEFAULT_APP_ORIGIN,
  sanitizeProductSlug,
} from '@/lib/brand/harvest-share';
import { BRAND_QR_COLORS, buildBrandedQrSvg } from '@/lib/brand/qr';
import { getDb, schema } from '@/lib/db';

export const runtime = 'nodejs';

const ALLOWED_IMAGE_ORIGINS = ['https://cdn.firstrainfarms.com/'];
const PUBLIC_ROOT = path.resolve(process.cwd(), 'public');
const FONTS_ROOT = path.resolve(process.cwd(), 'src/lib/brand/fonts');
const MAX_FETCH_BYTES = 6 * 1024 * 1024;

interface LoadedFont {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 500 | 600 | 700;
  style: 'normal' | 'italic';
}

let cachedFontsPromise: Promise<LoadedFont[]> | null = null;

function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

async function loadBrandFonts(): Promise<LoadedFont[]> {
  if (cachedFontsPromise) return cachedFontsPromise;
  cachedFontsPromise = (async () => {
    try {
      const [baskerville, loraItalic, dmMedium, dmBold] = await Promise.all([
        fs.readFile(path.join(FONTS_ROOT, 'LibreBaskerville-Bold.ttf')),
        fs.readFile(path.join(FONTS_ROOT, 'Lora-MediumItalic.ttf')),
        fs.readFile(path.join(FONTS_ROOT, 'DMSans-Medium.ttf')),
        fs.readFile(path.join(FONTS_ROOT, 'DMSans-Bold.ttf')),
      ]);
      return [
        {
          name: 'Libre Baskerville',
          data: toArrayBuffer(baskerville),
          weight: 700 as const,
          style: 'normal' as const,
        },
        {
          name: 'Lora',
          data: toArrayBuffer(loraItalic),
          weight: 500 as const,
          style: 'italic' as const,
        },
        {
          name: 'DM Sans',
          data: toArrayBuffer(dmMedium),
          weight: 500 as const,
          style: 'normal' as const,
        },
        {
          name: 'DM Sans',
          data: toArrayBuffer(dmBold),
          weight: 700 as const,
          style: 'normal' as const,
        },
      ];
    } catch {
      return [];
    }
  })();
  return cachedFontsPromise;
}

interface OgProductTile {
  slug: string;
  title: string;
  subtitle: string | null;
  village: string;
  state: string;
  imageDataUri: string | null;
}

async function readLocalPublicAssetAsDataUri(
  relPath: string,
  width: number,
  height: number,
  format: 'jpeg' | 'png' = 'jpeg',
): Promise<string | null> {
  try {
    const cleanRel = relPath.replace(/^\/+/, '');
    const resolved = path.resolve(PUBLIC_ROOT, cleanRel);
    if (!resolved.startsWith(`${PUBLIC_ROOT}${path.sep}`)) return null;
    const raw = await fs.readFile(resolved);
    const pipeline = sharp(raw).resize(width, height, { fit: 'cover', position: 'centre' });
    const out =
      format === 'png'
        ? await pipeline.png({ compressionLevel: 8 }).toBuffer()
        : await pipeline.jpeg({ quality: 84, mozjpeg: true }).toBuffer();
    return `data:image/${format};base64,${out.toString('base64')}`;
  } catch {
    return null;
  }
}

async function loadAllowedProductImageDataUri(
  rawUrl: string | null | undefined,
  width: number,
  height: number,
): Promise<string | null> {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/')) {
    return readLocalPublicAssetAsDataUri(trimmed, width, height, 'jpeg');
  }

  // Strict SSRF allowlist: only our public Cloudflare R2 CDN
  if (!ALLOWED_IMAGE_ORIGINS.some((prefix) => trimmed.startsWith(prefix))) {
    return null;
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    const res = await fetch(trimmed, {
      signal: ctrl.signal,
      next: { revalidate: 3600 },
    }).finally(() => clearTimeout(timer));

    if (!res.ok) return null;
    const len = Number(res.headers.get('content-length') ?? '0');
    if (len > MAX_FETCH_BYTES) return null;

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_FETCH_BYTES) return null;

    const jpegBuf = await sharp(Buffer.from(arrayBuf))
      .resize(width, height, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();

    return `data:image/jpeg;base64,${jpegBuf.toString('base64')}`;
  } catch {
    return null;
  }
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxLen * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,\-—;:\s]+$/, '')}…`;
}

const POSITIVE_BRAND_PILLS = ['Pure & Natural', 'Traditional Craft', 'Direct From Village'] as const;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const primarySlug = sanitizeProductSlug(searchParams.get('p'));
  const rawMore = searchParams.get('more') ?? '';
  const moreSlugs = rawMore
    .split(',')
    .map((s) => sanitizeProductSlug(s))
    .filter((s): s is string => Boolean(s && s !== primarySlug))
    .slice(0, 2);

  const format = searchParams.get('format') === 'story' ? 'story' : 'og';
  const isDownload = searchParams.get('download') === '1';
  const rawTotal = Number(searchParams.get('total') ?? '0');

  const requestedSlugs = primarySlug ? [primarySlug, ...moreSlugs] : moreSlugs;

  let tiles: OgProductTile[] = [];
  if (requestedSlugs.length > 0 && process.env.DATABASE_URL) {
    try {
      const db = getDb();
      const rows = await db
        .select({
          slug: schema.products.slug,
          title: schema.products.title,
          subtitle: schema.products.subtitle,
          village: schema.products.villageOrigin,
          state: schema.products.stateOrigin,
          imageUrlsJson: schema.products.imageUrlsJson,
        })
        .from(schema.products)
        .innerJoin(schema.vendors, eq(schema.products.vendorId, schema.vendors.id))
        .where(
          and(
            inArray(schema.products.slug, requestedSlugs),
            eq(schema.products.approvalStatus, 'APPROVED'),
            isNull(schema.products.deletedAt),
            eq(schema.vendors.status, 'ACTIVE'),
          ),
        );

      const bySlug = new Map(rows.map((r) => [r.slug, r]));
      const orderedRows = requestedSlugs
        .map((s) => bySlug.get(s))
        .filter((r): r is NonNullable<typeof r> => Boolean(r));

      const primaryDims = format === 'story' ? { w: 940, h: 920 } : { w: 540, h: 520 };
      const sideDims = format === 'story' ? { w: 180, h: 180 } : { w: 150, h: 150 };

      tiles = await Promise.all(
        orderedRows.map(async (row, idx) => {
          const heroUrl = Array.isArray(row.imageUrlsJson) ? row.imageUrlsJson[0] : null;
          const dims = idx === 0 ? primaryDims : sideDims;
          const imageDataUri = await loadAllowedProductImageDataUri(heroUrl, dims.w, dims.h);
          return {
            slug: row.slug,
            title: row.title,
            subtitle: row.subtitle ?? null,
            village: row.village,
            state: row.state,
            imageDataUri,
          };
        }),
      );
    } catch {
      tiles = [];
    }
  }

  const [fonts, logoDataUri, fallbackPhotoDataUri] = await Promise.all([
    loadBrandFonts(),
    readLocalPublicAssetAsDataUri('/brand/logos/logo-circular-icon.webp', 100, 100, 'png'),
    tiles.length === 0 || !tiles[0]?.imageDataUri
      ? readLocalPublicAssetAsDataUri(
          '/og-social-preview.jpg',
          format === 'story' ? 940 : 540,
          format === 'story' ? 920 : 520,
          'jpeg',
        )
      : Promise.resolve(null),
  ]);

  const primary = tiles[0] ?? {
    slug: 'shop',
    title: 'Village Farm Harvests',
    subtitle: 'Pure, honest Indian village foods grown by farming families across India.',
    village: 'Partner Villages',
    state: 'India',
    imageDataUri: fallbackPhotoDataUri,
  };
  const primaryImg = primary.imageDataUri ?? fallbackPhotoDataUri;
  const companions = tiles.slice(1, 3);
  const totalCount =
    Number.isFinite(rawTotal) && rawTotal > tiles.length
      ? Math.min(20, Math.floor(rawTotal))
      : tiles.length;
  const extraBeyondThree = Math.max(0, totalCount - (1 + companions.length));

  // Generate warm-cream scannable QR code for the 9:16 Instagram / WhatsApp Story Card
  let storyQrDataUri: string | null = null;
  if (format === 'story') {
    try {
      const shareParams = new URLSearchParams();
      if (primarySlug) shareParams.set('p', primarySlug);
      if (moreSlugs.length > 0) shareParams.set('more', moreSlugs.join(','));
      if (totalCount > 3) shareParams.set('total', String(totalCount));
      const destPath =
        companions.length > 0
          ? `/harvest-share?${shareParams.toString()}`
          : primarySlug
            ? `/products/${encodeURIComponent(primarySlug)}`
            : '/shop';
      const trackedQrUrl = buildTrackedShareUrl(destPath, 'instagram', DEFAULT_APP_ORIGIN);
      const qr = buildBrandedQrSvg(trackedQrUrl, {
        background: BRAND_QR_COLORS.cream,
        foreground: BRAND_QR_COLORS.forest,
        reserveCenterEmblem: false,
        margin: 2,
      });
      const qrPng = await sharp(Buffer.from(qr.svg))
        .resize(154, 154, { fit: 'contain' })
        .png({ compressionLevel: 9 })
        .toBuffer();
      storyQrDataUri = `data:image/png;base64,${qrPng.toString('base64')}`;
    } catch {
      storyQrDataUri = null;
    }
  }

  const width = format === 'story' ? 1080 : 1200;
  const height = format === 'story' ? 1920 : 630;
  const storyHeroHeight = companions.length > 0 ? 730 : 900;
  const storySubtitle = primary.subtitle?.trim()
    ? truncateText(primary.subtitle, 118)
    : `Pure, honest harvest grown with care by village families in ${primary.village}.`;

  const jsx =
    format === 'story' ? (
      /* 9:16 Heirloom Feel-Good Instagram / WhatsApp Status Postcard (1080x1920) */
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          backgroundColor: '#F4EEE1',
          padding: '32px',
          fontFamily: 'DM Sans, sans-serif',
          color: '#1E3F32',
        }}
      >
        {/* Delicate Botanical Heirloom Frame */}
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            borderRadius: '44px',
            border: '2px solid rgba(166,90,56,0.28)',
            backgroundColor: '#F8F3E8',
            padding: '44px 44px 42px 44px',
          }}
        >
          {/* Centered Calm Brand Crest */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center' }}>
              {logoDataUri ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoDataUri}
                  alt="First Rain Farms"
                  width={76}
                  height={76}
                  style={{ borderRadius: '38px', marginRight: '18px' }}
                />
              ) : null}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                <span
                  style={{
                    fontFamily: 'Libre Baskerville',
                    fontSize: '38px',
                    fontWeight: 700,
                    color: '#1E3F32',
                    letterSpacing: '-0.01em',
                  }}
                >
                  First Rain Farms
                </span>
                <span
                  style={{
                    fontFamily: 'Lora',
                    fontStyle: 'italic',
                    fontSize: '23px',
                    fontWeight: 500,
                    color: '#A65A38',
                    marginTop: '2px',
                  }}
                >
                  Life Grows Here, Naturally.
                </span>
              </div>
            </div>
          </div>

          {/* Lush Framed Hero Photograph with Warm Forest Overlay */}
          <div
            style={{
              display: 'flex',
              width: '100%',
              height: `${storyHeroHeight}px`,
              borderRadius: '36px',
              overflow: 'hidden',
              border: '2px solid rgba(30,63,50,0.12)',
              backgroundColor: '#1E3F32',
              position: 'relative',
              marginTop: '26px',
            }}
          >
            {primaryImg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={primaryImg}
                alt={primary.title}
                width={924}
                height={storyHeroHeight}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : null}

            {/* Warm Village Origin Seal */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                position: 'absolute',
                top: '28px',
                left: '28px',
                backgroundColor: 'rgba(244,238,225,0.95)',
                color: '#1E3F32',
                borderRadius: '999px',
                padding: '12px 24px',
                border: '1.5px solid rgba(166,90,56,0.35)',
                fontSize: '18px',
                fontWeight: 700,
                letterSpacing: '0.12em',
              }}
            >
              <div
                style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '5px',
                  backgroundColor: '#A65A38',
                  marginRight: '12px',
                }}
              />
              {`${primary.village.toUpperCase()} · ${primary.state.toUpperCase()}`}
            </div>

            {/* Velvety Forest Bottom Scrim + Editorial Typography */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
                position: 'absolute',
                bottom: '0px',
                left: '0px',
                right: '0px',
                padding: '150px 42px 40px 42px',
                background:
                  'linear-gradient(to top, rgba(18,41,32,0.93) 0%, rgba(18,41,32,0.68) 54%, rgba(18,41,32,0) 100%)',
              }}
            >
              <span
                style={{
                  fontSize: '16px',
                  fontWeight: 700,
                  letterSpacing: '0.2em',
                  color: '#E5B475',
                }}
              >
                FRESH VILLAGE HARVEST
              </span>
              <span
                style={{
                  fontFamily: 'Libre Baskerville',
                  fontSize: '62px',
                  fontWeight: 700,
                  lineHeight: 1.12,
                  color: '#F4EEE1',
                  marginTop: '10px',
                }}
              >
                {truncateText(primary.title, 32)}
              </span>
              <span
                style={{
                  fontFamily: 'Lora',
                  fontStyle: 'italic',
                  fontSize: '25px',
                  fontWeight: 500,
                  color: 'rgba(244,238,225,0.94)',
                  marginTop: '12px',
                  lineHeight: 1.38,
                }}
              >
                {storySubtitle}
              </span>
            </div>
          </div>

          {/* Feel-Good Serene Editorial Quote + Companion Basket / Brand Pills */}
          {companions.length > 0 ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                marginTop: '24px',
              }}
            >
              <span
                style={{
                  fontFamily: 'Lora',
                  fontStyle: 'italic',
                  fontSize: '34px',
                  fontWeight: 500,
                  color: '#1E3F32',
                  textAlign: 'center',
                  lineHeight: 1.28,
                }}
              >
                &ldquo;When you know the village, every meal feels closer to home.&rdquo;
              </span>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  width: '100%',
                  marginTop: '22px',
                  backgroundColor: '#F1E8D6',
                  borderRadius: '28px',
                  border: '1.5px solid rgba(166,90,56,0.2)',
                  padding: '22px 24px',
                }}
              >
                <span
                  style={{
                    fontSize: '16px',
                    fontWeight: 700,
                    letterSpacing: '0.16em',
                    color: '#A65A38',
                    marginBottom: '14px',
                  }}
                >
                  {extraBeyondThree > 0
                    ? `ALSO IN THIS VILLAGE BASKET (+${extraBeyondThree} MORE)`
                    : 'ALSO IN THIS VILLAGE BASKET'}
                </span>
                <div style={{ display: 'flex', flexDirection: 'row' }}>
                  {companions.map((item, idx) => (
                    <div
                      key={item.slug}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        flex: 1,
                        backgroundColor: '#FAF6EE',
                        borderRadius: '20px',
                        padding: '14px',
                        marginRight: idx === 0 && companions.length > 1 ? '16px' : '0px',
                      }}
                    >
                      {item.imageDataUri ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.imageDataUri}
                          alt={item.title}
                          width={96}
                          height={96}
                          style={{
                            borderRadius: '16px',
                            objectFit: 'cover',
                            marginRight: '14px',
                          }}
                        />
                      ) : null}
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <span
                          style={{
                            fontFamily: 'Libre Baskerville',
                            fontSize: '21px',
                            fontWeight: 700,
                            color: '#1E3F32',
                            lineHeight: 1.22,
                          }}
                        >
                          {truncateText(item.title, 22)}
                        </span>
                        <span
                          style={{
                            fontFamily: 'Lora',
                            fontStyle: 'italic',
                            fontSize: '18px',
                            color: '#6E8473',
                            marginTop: '4px',
                          }}
                        >
                          {item.village}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                padding: '18px 20px 10px 20px',
                marginTop: '14px',
              }}
            >
              {/* Delicate Golden Hairline Ornament */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '22px',
                }}
              >
                <div
                  style={{
                    width: '80px',
                    height: '2px',
                    backgroundColor: 'rgba(166,90,56,0.35)',
                  }}
                />
                <div
                  style={{
                    width: '10px',
                    height: '10px',
                    backgroundColor: '#C98A4B',
                    transform: 'rotate(45deg)',
                    marginLeft: '18px',
                    marginRight: '18px',
                  }}
                />
                <div
                  style={{
                    width: '80px',
                    height: '2px',
                    backgroundColor: 'rgba(166,90,56,0.35)',
                  }}
                />
              </div>

              <span
                style={{
                  fontFamily: 'Lora',
                  fontStyle: 'italic',
                  fontSize: '40px',
                  fontWeight: 500,
                  lineHeight: 1.28,
                  color: '#1E3F32',
                  maxWidth: '820px',
                }}
              >
                &ldquo;When you know the village, every meal feels closer to home.&rdquo;
              </span>

              <span
                style={{
                  fontSize: '23px',
                  fontWeight: 500,
                  color: '#526A60',
                  marginTop: '20px',
                  lineHeight: 1.45,
                  maxWidth: '780px',
                }}
              >
                {`Grown by village families in ${primary.village}, guided by generations of care — pure, honest food straight from nature.`}
              </span>

              {/* 3 Warm Harmonious Pills */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  justifyContent: 'center',
                  width: '100%',
                  marginTop: '34px',
                }}
              >
                {POSITIVE_BRAND_PILLS.map((pill, idx) => (
                  <div
                    key={pill}
                    style={{
                      display: 'flex',
                      flex: 1,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: '#EFE6D4',
                      border: '1.5px solid rgba(166,90,56,0.22)',
                      borderRadius: '999px',
                      padding: '15px 18px',
                      fontSize: '19px',
                      fontWeight: 700,
                      color: '#1E3F32',
                      marginRight: idx < 2 ? '16px' : '0px',
                    }}
                  >
                    {pill}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Grounded Deep-Forest Footer with Ochre Hairline & Warm-Cream QR */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#1E3F32',
              borderRadius: '32px',
              border: '2px solid rgba(201,138,75,0.4)',
              padding: '30px 36px',
              marginTop: '22px',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, paddingRight: '24px' }}>
              <span
                style={{
                  fontSize: '16px',
                  fontWeight: 700,
                  letterSpacing: '0.18em',
                  color: '#E0AE6E',
                }}
              >
                HELP VILLAGE FARMERS REACH MORE FAMILY
              </span>
              <span
                style={{
                  fontFamily: 'Libre Baskerville',
                  fontSize: '42px',
                  fontWeight: 700,
                  color: '#F4EEE1',
                  marginTop: '8px',
                }}
              >
                FirstRainFarms.com
              </span>
              <span
                style={{
                  fontFamily: 'Lora',
                  fontStyle: 'italic',
                  fontSize: '21px',
                  color: '#D5E1DB',
                  marginTop: '8px',
                }}
              >
                Scan to explore pure village harvests for your home
              </span>
            </div>

            {storyQrDataUri ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  backgroundColor: '#F4EEE1',
                  borderRadius: '22px',
                  border: '2px solid rgba(201,138,75,0.45)',
                  padding: '10px',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={storyQrDataUri}
                  alt="Scan to open FirstRainFarms.com"
                  width={154}
                  height={154}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    ) : (
      /* 1200x630 Heirloom Landscape OG Card for WhatsApp, Facebook, X & Instagram DM */
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          backgroundColor: '#F4EEE1',
          padding: '22px',
          fontFamily: 'DM Sans, sans-serif',
          color: '#1E3F32',
        }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'row',
            borderRadius: '30px',
            border: '1.5px solid rgba(166,90,56,0.28)',
            backgroundColor: '#F8F3E8',
            padding: '28px',
          }}
        >
          {/* Left: Highest-Amount Product Hero Photo */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: companions.length > 0 ? '468px' : '492px',
              height: '100%',
              borderRadius: '24px',
              overflow: 'hidden',
              border: '1.5px solid rgba(30,63,50,0.14)',
              backgroundColor: '#E8DFCC',
              position: 'relative',
            }}
          >
            {primaryImg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={primaryImg}
                alt={primary.title}
                width={companions.length > 0 ? 468 : 492}
                height={530}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : null}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                position: 'absolute',
                bottom: '16px',
                left: '16px',
                backgroundColor: 'rgba(244,238,225,0.95)',
                color: '#1E3F32',
                borderRadius: '999px',
                border: '1px solid rgba(166,90,56,0.35)',
                padding: '8px 18px',
                fontSize: '15px',
                fontWeight: 700,
              }}
            >
              <div
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '4px',
                  backgroundColor: '#A65A38',
                  marginRight: '9px',
                }}
              />
              {`${primary.village}, ${primary.state}`}
            </div>
          </div>

          {/* Right: Brand + Editorial Headline + Up to 2 Companion Products */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              flex: 1,
              paddingLeft: '34px',
            }}
          >
            {/* Brand Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                {logoDataUri ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={logoDataUri}
                    alt="First Rain Farms"
                    width={48}
                    height={48}
                    style={{ borderRadius: '24px', marginRight: '12px' }}
                  />
                ) : null}
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span
                    style={{
                      fontFamily: 'Libre Baskerville',
                      fontSize: '22px',
                      fontWeight: 700,
                      color: '#1E3F32',
                    }}
                  >
                    First Rain Farms
                  </span>
                  <span
                    style={{
                      fontFamily: 'Lora',
                      fontStyle: 'italic',
                      fontSize: '15px',
                      fontWeight: 500,
                      color: '#A65A38',
                    }}
                  >
                    Life Grows Here, Naturally.
                  </span>
                </div>
              </div>
              <span
                style={{
                  backgroundColor: '#1E3F32',
                  color: '#F4EEE1',
                  borderRadius: '999px',
                  padding: '7px 15px',
                  fontSize: '12px',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                }}
              >
                VILLAGE HARVEST
              </span>
            </div>

            {/* Primary Headline */}
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: '12px' }}>
              <span
                style={{
                  fontFamily: 'Libre Baskerville',
                  fontSize: companions.length > 0 ? '36px' : '44px',
                  fontWeight: 700,
                  lineHeight: 1.14,
                  color: '#1E3F32',
                }}
              >
                {truncateText(primary.title, companions.length > 0 ? 34 : 44)}
              </span>
              <span
                style={{
                  fontFamily: 'Lora',
                  fontStyle: 'italic',
                  fontSize: '19px',
                  color: '#4F665C',
                  marginTop: '12px',
                  lineHeight: 1.38,
                }}
              >
                {companions.length > 0
                  ? `Pure village harvests from ${primary.village} — shared with ${companions.length} companion farm pick${companions.length === 1 ? '' : 's'}.`
                  : `Grown by village families in ${primary.village}, ${primary.state} — pure, honest food made for your home.`}
              </span>
            </div>

            {/* Companion 2 Products Showcase (Multi-Product Orders) */}
            {companions.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', marginTop: '14px' }}>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    letterSpacing: '0.15em',
                    color: '#A65A38',
                    marginBottom: '10px',
                  }}
                >
                  {extraBeyondThree > 0
                    ? `ALSO IN THIS VILLAGE BASKET (+${extraBeyondThree} MORE)`
                    : 'ALSO IN THIS VILLAGE BASKET'}
                </span>
                <div style={{ display: 'flex', flexDirection: 'row' }}>
                  {companions.map((item, idx) => (
                    <div
                      key={item.slug}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        flex: 1,
                        backgroundColor: '#EFE6D4',
                        borderRadius: '18px',
                        border: '1px solid rgba(166,90,56,0.2)',
                        padding: '10px 12px',
                        marginRight: idx === 0 && companions.length > 1 ? '12px' : '0px',
                      }}
                    >
                      {item.imageDataUri ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.imageDataUri}
                          alt={item.title}
                          width={64}
                          height={64}
                          style={{
                            borderRadius: '12px',
                            objectFit: 'cover',
                            marginRight: '12px',
                          }}
                        />
                      ) : null}
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <span
                          style={{
                            fontFamily: 'Libre Baskerville',
                            fontSize: '15px',
                            fontWeight: 700,
                            color: '#1E3F32',
                            lineHeight: 1.22,
                          }}
                        >
                          {truncateText(item.title, 20)}
                        </span>
                        <span
                          style={{
                            fontFamily: 'Lora',
                            fontStyle: 'italic',
                            fontSize: '13px',
                            color: '#6E8473',
                            marginTop: '3px',
                          }}
                        >
                          {item.village}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  marginTop: '14px',
                }}
              >
                {POSITIVE_BRAND_PILLS.map((pill, idx) => (
                  <span
                    key={pill}
                    style={{
                      backgroundColor: '#EFE6D4',
                      border: '1px solid rgba(166,90,56,0.24)',
                      borderRadius: '999px',
                      padding: '8px 16px',
                      fontSize: '14px',
                      fontWeight: 700,
                      color: '#1E3F32',
                      marginRight: idx < 2 ? '10px' : '0px',
                    }}
                  >
                    {pill}
                  </span>
                ))}
              </div>
            )}

            {/* Bottom Domain Bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderTop: '1.5px solid rgba(166,90,56,0.22)',
                paddingTop: '16px',
                marginTop: '14px',
              }}
            >
              <span
                style={{
                  fontFamily: 'Libre Baskerville',
                  fontSize: '18px',
                  fontWeight: 700,
                  color: '#1E3F32',
                }}
              >
                FirstRainFarms.com
              </span>
              <span
                style={{
                  fontSize: '14px',
                  fontWeight: 700,
                  color: '#A65A38',
                }}
              >
                Help Village Farmers Reach More Family
              </span>
            </div>
          </div>
        </div>
      </div>
    );

  const imageResponse = new ImageResponse(jsx, {
    width,
    height,
    ...(fonts.length > 0 ? { fonts } : {}),
  });
  const pngBuffer = Buffer.from(await imageResponse.arrayBuffer());

  // Compress via sharp to crisp JPEG (< 100 KB for OG cards -> reliable WhatsApp & Facebook previews)
  const jpegBuffer = await sharp(pngBuffer)
    .jpeg({ quality: format === 'story' ? 86 : 82, mozjpeg: true })
    .toBuffer();

  const filename = `first-rain-farms-${primary.slug}-${format}.jpg`;
  const headers: Record<string, string> = {
    'Content-Type': 'image/jpeg',
    'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
  };
  if (isDownload) {
    headers['Content-Disposition'] = `attachment; filename="${filename}"`;
  }

  return new NextResponse(new Uint8Array(jpegBuffer), { status: 200, headers });
}
