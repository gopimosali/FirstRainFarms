import fs from 'node:fs/promises';
import path from 'node:path';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { ImageResponse } from 'next/og';
import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { sanitizeProductSlug } from '@/lib/brand/harvest-share';
import { getDb, schema } from '@/lib/db';

export const runtime = 'nodejs';

const ALLOWED_IMAGE_ORIGINS = ['https://cdn.firstrainfarms.com/'];
const PUBLIC_ROOT = path.resolve(process.cwd(), 'public');
const MAX_FETCH_BYTES = 6 * 1024 * 1024;

interface OgProductTile {
  slug: string;
  title: string;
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
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();

    return `data:image/jpeg;base64,${jpegBuf.toString('base64')}`;
  } catch {
    return null;
  }
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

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

      const primaryDims = format === 'story' ? { w: 880, h: 760 } : { w: 540, h: 520 };
      const sideDims = format === 'story' ? { w: 180, h: 180 } : { w: 150, h: 150 };

      tiles = await Promise.all(
        orderedRows.map(async (row, idx) => {
          const heroUrl = Array.isArray(row.imageUrlsJson) ? row.imageUrlsJson[0] : null;
          const dims = idx === 0 ? primaryDims : sideDims;
          const imageDataUri = await loadAllowedProductImageDataUri(heroUrl, dims.w, dims.h);
          return {
            slug: row.slug,
            title: row.title,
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

  const [logoDataUri, fallbackPhotoDataUri] = await Promise.all([
    readLocalPublicAssetAsDataUri('/brand/logos/logo-circular-icon.webp', 96, 96, 'png'),
    tiles.length === 0 || !tiles[0]?.imageDataUri
      ? readLocalPublicAssetAsDataUri(
          '/og-social-preview.jpg',
          format === 'story' ? 880 : 540,
          format === 'story' ? 760 : 520,
          'jpeg',
        )
      : Promise.resolve(null),
  ]);

  const primary = tiles[0] ?? {
    slug: 'shop',
    title: 'Small-Batch Village Harvests',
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

  const width = format === 'story' ? 1080 : 1200;
  const height = format === 'story' ? 1920 : 630;

  const jsx =
    format === 'story' ? (
      /* 9:16 Instagram / WhatsApp Status Story Card (1080x1920) */
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#F4EEE1',
          padding: '64px 56px',
          fontFamily: 'Georgia, serif',
          color: '#1E3F32',
        }}
      >
        {/* Top Brand Crest */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '2px solid rgba(30,63,50,0.14)',
            paddingBottom: '28px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {logoDataUri ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoDataUri}
                alt="First Rain Farms"
                width={84}
                height={84}
                style={{ borderRadius: '42px', marginRight: '20px' }}
              />
            ) : null}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span
                style={{
                  fontSize: '34px',
                  fontWeight: 700,
                  letterSpacing: '0.02em',
                  color: '#1E3F32',
                }}
              >
                First Rain Farms
              </span>
              <span
                style={{
                  fontSize: '20px',
                  fontFamily: 'sans-serif',
                  fontWeight: 600,
                  letterSpacing: '0.16em',
                  color: '#A65A38',
                  marginTop: '4px',
                }}
              >
                LIFE GROWS HERE, NATURALLY.
              </span>
            </div>
          </div>
          <div
            style={{
              display: 'flex',
              backgroundColor: '#1E3F32',
              color: '#F4EEE1',
              borderRadius: '999px',
              padding: '12px 24px',
              fontSize: '20px',
              fontFamily: 'sans-serif',
              fontWeight: 700,
            }}
          >
            VILLAGE HARVEST
          </div>
        </div>

        {/* Center Hero Feature */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            marginTop: '36px',
            flexGrow: 1,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              marginBottom: '20px',
            }}
          >
            <span
              style={{
                backgroundColor: '#A65A38',
                color: '#FFFFFF',
                borderRadius: '999px',
                padding: '10px 24px',
                fontSize: '22px',
                fontFamily: 'sans-serif',
                fontWeight: 700,
                letterSpacing: '0.08em',
              }}
            >
              {`FROM ${primary.village.toUpperCase()}, ${primary.state.toUpperCase()}`}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              width: '100%',
              height: companions.length > 0 ? '680px' : '820px',
              borderRadius: '36px',
              overflow: 'hidden',
              border: '3px solid rgba(30,63,50,0.14)',
              backgroundColor: '#E8DFCC',
            }}
          >
            {primaryImg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={primaryImg}
                alt={primary.title}
                width={968}
                height={companions.length > 0 ? 680 : 820}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : null}
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              marginTop: '34px',
            }}
          >
            <span style={{ fontSize: '52px', fontWeight: 700, lineHeight: 1.12, color: '#1E3F32' }}>
              {truncateText(primary.title, 42)}
            </span>
            <span
              style={{
                fontSize: '26px',
                fontFamily: 'sans-serif',
                color: '#465F54',
                marginTop: '14px',
                lineHeight: 1.4,
              }}
            >
              {`I just supported village farming families in ${primary.village} with fresh, direct-from-farm food.`}
            </span>
          </div>

          {/* Companion products when multi-product order */}
          {companions.length > 0 ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                marginTop: '32px',
                backgroundColor: '#FFFFFF',
                borderRadius: '28px',
                border: '2px solid rgba(30,63,50,0.12)',
                padding: '24px',
              }}
            >
              <span
                style={{
                  fontSize: '18px',
                  fontFamily: 'sans-serif',
                  fontWeight: 700,
                  letterSpacing: '0.14em',
                  color: '#A65A38',
                  marginBottom: '16px',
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
                      backgroundColor: '#F9F5EC',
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
                          borderRadius: '14px',
                          objectFit: 'cover',
                          marginRight: '14px',
                        }}
                      />
                    ) : null}
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <span
                        style={{
                          fontSize: '22px',
                          fontWeight: 700,
                          color: '#1E3F32',
                          lineHeight: 1.2,
                        }}
                      >
                        {truncateText(item.title, 26)}
                      </span>
                      <span
                        style={{
                          fontSize: '18px',
                          fontFamily: 'sans-serif',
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
          ) : null}
        </div>

        {/* Footer CTA Band */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#1E3F32',
            borderRadius: '28px',
            padding: '32px 40px',
            marginTop: '36px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span
              style={{
                fontSize: '20px',
                fontFamily: 'sans-serif',
                fontWeight: 600,
                letterSpacing: '0.14em',
                color: '#C98A4B',
              }}
            >
              DIRECT FROM INDIAN VILLAGE FARMERS
            </span>
            <span
              style={{
                fontSize: '38px',
                fontWeight: 700,
                color: '#F4EEE1',
                marginTop: '6px',
              }}
            >
              FirstRainFarms.com
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              backgroundColor: '#A65A38',
              color: '#FFFFFF',
              borderRadius: '999px',
              padding: '16px 32px',
              fontSize: '24px',
              fontFamily: 'sans-serif',
              fontWeight: 700,
            }}
          >
            Order Fresh
          </div>
        </div>
      </div>
    ) : (
      /* 1200x630 Landscape OG Card for WhatsApp, Facebook, X & Instagram DM */
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'row',
          backgroundColor: '#F4EEE1',
          padding: '38px',
          fontFamily: 'Georgia, serif',
          color: '#1E3F32',
        }}
      >
        {/* Left: Highest-Amount Product Hero Photo */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: companions.length > 0 ? '480px' : '510px',
            height: '100%',
            borderRadius: '28px',
            overflow: 'hidden',
            border: '2px solid rgba(30,63,50,0.14)',
            backgroundColor: '#E8DFCC',
            position: 'relative',
          }}
        >
          {primaryImg ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={primaryImg}
              alt={primary.title}
              width={companions.length > 0 ? 480 : 510}
              height={554}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : null}
          <div
            style={{
              display: 'flex',
              position: 'absolute',
              bottom: '18px',
              left: '18px',
              backgroundColor: 'rgba(30,63,50,0.92)',
              color: '#F4EEE1',
              borderRadius: '999px',
              padding: '8px 18px',
              fontSize: '16px',
              fontFamily: 'sans-serif',
              fontWeight: 700,
            }}
          >
            {`${primary.village}, ${primary.state}`}
          </div>
        </div>

        {/* Right: Brand + Highest-Amount Product Title + Up to 2 Companion Products */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            flex: 1,
            paddingLeft: '36px',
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
                <span style={{ fontSize: '22px', fontWeight: 700, color: '#1E3F32' }}>
                  First Rain Farms
                </span>
                <span
                  style={{
                    fontSize: '12px',
                    fontFamily: 'sans-serif',
                    fontWeight: 700,
                    letterSpacing: '0.16em',
                    color: '#A65A38',
                  }}
                >
                  LIFE GROWS HERE, NATURALLY.
                </span>
              </div>
            </div>
            <span
              style={{
                backgroundColor: '#1E3F32',
                color: '#F4EEE1',
                borderRadius: '999px',
                padding: '6px 14px',
                fontSize: '13px',
                fontFamily: 'sans-serif',
                fontWeight: 700,
              }}
            >
              DIRECT FROM VILLAGE
            </span>
          </div>

          {/* Primary Headline */}
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: '14px' }}>
            <span
              style={{
                fontSize: companions.length > 0 ? '36px' : '44px',
                fontWeight: 700,
                lineHeight: 1.12,
                color: '#1E3F32',
              }}
            >
              {truncateText(primary.title, companions.length > 0 ? 38 : 48)}
            </span>
            <span
              style={{
                fontSize: '18px',
                fontFamily: 'sans-serif',
                color: '#4D655B',
                marginTop: '10px',
                lineHeight: 1.35,
              }}
            >
              {companions.length > 0
                ? `Featured village harvest from ${primary.village} — shared with ${companions.length} companion farm pick${companions.length === 1 ? '' : 's'}.`
                : `Small-batch village harvest crafted by farming families in ${primary.village}, ${primary.state}.`}
            </span>
          </div>

          {/* Companion 2 Products Showcase (Multi-Product Orders) */}
          {companions.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: '14px' }}>
              <span
                style={{
                  fontSize: '12px',
                  fontFamily: 'sans-serif',
                  fontWeight: 700,
                  letterSpacing: '0.14em',
                  color: '#A65A38',
                  marginBottom: '10px',
                }}
              >
                {extraBeyondThree > 0
                  ? `PLUS ${companions.length} MORE IN THIS BASKET (+${extraBeyondThree} OTHERS)`
                  : `ALSO IN THIS VILLAGE HARVEST BASKET`}
              </span>
              <div style={{ display: 'flex', flexDirection: 'row' }}>
                {companions.map((item, idx) => (
                  <div
                    key={item.slug}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      flex: 1,
                      backgroundColor: '#FFFFFF',
                      borderRadius: '18px',
                      border: '1.5px solid rgba(30,63,50,0.12)',
                      padding: '10px 12px',
                      marginRight: idx === 0 && companions.length > 1 ? '12px' : '0px',
                    }}
                  >
                    {item.imageDataUri ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageDataUri}
                        alt={item.title}
                        width={68}
                        height={68}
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
                          fontSize: '16px',
                          fontWeight: 700,
                          color: '#1E3F32',
                          lineHeight: 1.2,
                        }}
                      >
                        {truncateText(item.title, 22)}
                      </span>
                      <span
                        style={{
                          fontSize: '13px',
                          fontFamily: 'sans-serif',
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
              {['Single-Village Origin', 'Small-Batch Fresh', 'QR Batch Traced'].map(
                (pill, idx) => (
                  <span
                    key={pill}
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: '1.5px solid rgba(30,63,50,0.14)',
                      borderRadius: '999px',
                      padding: '8px 16px',
                      fontSize: '14px',
                      fontFamily: 'sans-serif',
                      fontWeight: 600,
                      color: '#1E3F32',
                      marginRight: idx < 2 ? '10px' : '0px',
                    }}
                  >
                    {pill}
                  </span>
                ),
              )}
            </div>
          )}

          {/* Bottom Domain Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderTop: '1.5px solid rgba(30,63,50,0.14)',
              paddingTop: '16px',
              marginTop: '16px',
            }}
          >
            <span
              style={{
                fontSize: '18px',
                fontFamily: 'sans-serif',
                fontWeight: 700,
                color: '#1E3F32',
              }}
            >
              FirstRainFarms.com
            </span>
            <span
              style={{
                fontSize: '15px',
                fontFamily: 'sans-serif',
                fontWeight: 700,
                color: '#A65A38',
              }}
            >
              Help Village Farmers Reach More Family
            </span>
          </div>
        </div>
      </div>
    );

  const imageResponse = new ImageResponse(jsx, { width, height });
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
