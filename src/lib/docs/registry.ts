import { readFile } from 'node:fs/promises';
import path from 'node:path';

export interface GuideDocEntry {
  slug: string;
  title: string;
  shortTitle: string;
  audience: 'Staff' | 'Dev & AI' | 'Setup' | 'Brand' | 'Module Spec';
  summary: string;
  relativePath: string;
  group: 'core' | 'modules';
}

export const CORE_GUIDE_DOCS: readonly GuideDocEntry[] = [
  {
    slug: 'staff',
    title: 'Staff & Operations User Guide',
    shortTitle: 'Staff & Operations',
    audience: 'Staff',
    summary:
      'Daily UPI verification, packing & dispatch, Batch Codes, glossary, team roles, and troubleshooting.',
    relativePath: 'STAFF_OPERATIONS_GUIDE.md',
    group: 'core',
  },
  {
    slug: 'developer',
    title: 'Developer & AI Reference Guide',
    shortTitle: 'Developer & AI',
    audience: 'Dev & AI',
    summary:
      'Local setup, codebase map, end-to-end file pointers, permission & migration checklists.',
    relativePath: 'DEVELOPER_GUIDE.md',
    group: 'core',
  },
  {
    slug: 'onboarding',
    title: 'Zero-to-Live Store Onboarding',
    shortTitle: 'Empty-DB Setup',
    audience: 'Setup',
    summary:
      'Step-by-step sequence for taking an empty production database to live storefront products.',
    relativePath: 'PRODUCT_ONBOARDING_GUIDE.md',
    group: 'core',
  },
  {
    slug: 'branding',
    title: 'Brand Identity & Copy Guidelines',
    shortTitle: 'Brand Guidelines',
    audience: 'Brand',
    summary:
      'Colors, typography, logos, village storytelling standards, and prohibited unverified claims.',
    relativePath: 'BRANDING.md',
    group: 'core',
  },
] as const;

export const MODULE_GUIDE_DOCS: readonly GuideDocEntry[] = [
  {
    slug: '01-architecture-and-infrastructure',
    title: '01 · Architecture & Infrastructure',
    shortTitle: '01 · Architecture',
    audience: 'Module Spec',
    summary: 'Next.js modular monolith, Supavisor pooling, R2, backups, ISR.',
    relativePath: 'modules/01-architecture-and-infrastructure.md',
    group: 'modules',
  },
  {
    slug: '02-auth-rbac-and-permissions',
    title: '02 · Auth, RBAC & Permissions',
    shortTitle: '02 · Auth & RBAC',
    audience: 'Module Spec',
    summary: 'Better Auth DB sessions, OTP/OAuth, 21 permissions, vendor scoping.',
    relativePath: 'modules/02-auth-rbac-and-permissions.md',
    group: 'modules',
  },
  {
    slug: '03-catalog-and-batch-management',
    title: '03 · Catalog & Batch Management',
    shortTitle: '03 · Catalog & Batches',
    audience: 'Module Spec',
    summary: 'Products, variants, HSN/GST, harvest batches, FEFO, approvals.',
    relativePath: 'modules/03-catalog-and-batch-management.md',
    group: 'modules',
  },
  {
    slug: '04-inventory-and-reservations',
    title: '04 · Inventory & Reservations',
    shortTitle: '04 · Inventory',
    audience: 'Module Spec',
    summary: 'on_hand/reserved/available, atomic holds, TTL expiry cron.',
    relativePath: 'modules/04-inventory-and-reservations.md',
    group: 'modules',
  },
  {
    slug: '05-cart-checkout-and-payments',
    title: '05 · Cart, Checkout & Payments',
    shortTitle: '05 · Checkout & Payments',
    audience: 'Module Spec',
    summary: 'Cart, Razorpay prepaid checkout, webhooks, late-payment recovery.',
    relativePath: 'modules/05-cart-checkout-and-payments.md',
    group: 'modules',
  },
  {
    slug: '06-orders-fulfillment-and-claims',
    title: '06 · Orders, Fulfillment & Claims',
    shortTitle: '06 · Orders & Claims',
    audience: 'Module Spec',
    summary: 'Order state machines, refund waterfall, claims, GST Credit Notes.',
    relativePath: 'modules/06-orders-fulfillment-and-claims.md',
    group: 'modules',
  },
  {
    slug: '07-shipping-and-logistics',
    title: '07 · Shipping & Logistics',
    shortTitle: '07 · Shipping',
    audience: 'Module Spec',
    summary: 'Local rider, courier/Shiprocket, PIN serviceability, NDR/RTO.',
    relativePath: 'modules/07-shipping-and-logistics.md',
    group: 'modules',
  },
  {
    slug: '08-vendors-and-payout-ledger',
    title: '08 · Vendors & Payout Ledger',
    shortTitle: '08 · Vendors & Ledger',
    audience: 'Module Spec',
    summary: 'Seller of Record, double-entry ledger, 48h & HUB_QC_PASSED settlements.',
    relativePath: 'modules/08-vendors-and-payout-ledger.md',
    group: 'modules',
  },
  {
    slug: '09-promotions-bundles-and-seasonal',
    title: '09 · Promotions, Bundles & Seasonal',
    shortTitle: '09 · Promotions',
    audience: 'Module Spec',
    summary: 'Coupons, bundle expansion, gifting, seasonal drops.',
    relativePath: 'modules/09-promotions-bundles-and-seasonal.md',
    group: 'modules',
  },
  {
    slug: '10-dashboards-and-portals',
    title: '10 · Dashboards & Portals',
    shortTitle: '10 · Consoles',
    audience: 'Module Spec',
    summary: 'Admin, Staff & Vendor console routes and permissions.',
    relativePath: 'modules/10-dashboards-and-portals.md',
    group: 'modules',
  },
  {
    slug: '11-reporting-gst-and-analytics',
    title: '11 · Reporting, GST & Analytics',
    shortTitle: '11 · GST & Reports',
    audience: 'Module Spec',
    summary: 'GST math, fiscal counters, statutory invoices, CSV exports.',
    relativePath: 'modules/11-reporting-gst-and-analytics.md',
    group: 'modules',
  },
  {
    slug: '12-notifications-and-communications',
    title: '12 · Notifications & Communications',
    shortTitle: '12 · Notifications',
    audience: 'Module Spec',
    summary: 'WhatsApp Cloud API, MSG91 OTP, Resend outbox.',
    relativePath: 'modules/12-notifications-and-communications.md',
    group: 'modules',
  },
  {
    slug: '13-customer-wallet-reviews-and-loyalty',
    title: '13 · Wallet, Reviews & Loyalty',
    shortTitle: '13 · Wallet & Reviews',
    audience: 'Module Spec',
    summary: 'Append-only wallet ledger, FIFO expiry, moderated reviews.',
    relativePath: 'modules/13-customer-wallet-reviews-and-loyalty.md',
    group: 'modules',
  },
  {
    slug: '14-cms-storefront-seo-and-traceability',
    title: '14 · Storefront, SEO & Traceability',
    shortTitle: '14 · Storefront & QR',
    audience: 'Module Spec',
    summary: 'Storefront settings, feeds, QR batch pages.',
    relativePath: 'modules/14-cms-storefront-seo-and-traceability.md',
    group: 'modules',
  },
  {
    slug: '15-background-jobs-observability-and-security',
    title: '15 · Jobs, Observability & Security',
    shortTitle: '15 · Jobs & Security',
    audience: 'Module Spec',
    summary: 'Inngest crons, R2 quarantine, RLS, rate limits.',
    relativePath: 'modules/15-background-jobs-observability-and-security.md',
    group: 'modules',
  },
  {
    slug: '16-database-schema-and-api-contracts',
    title: '16 · Database Schema & API Contracts',
    shortTitle: '16 · DB & APIs',
    audience: 'Module Spec',
    summary: 'PostgreSQL tables, constraints, and API auth contracts.',
    relativePath: 'modules/16-database-schema-and-api-contracts.md',
    group: 'modules',
  },
  {
    slug: '17-international-weekly-shipping',
    title: '17 · International Weekly Shipping',
    shortTitle: '17 · Export Shipping',
    audience: 'Module Spec',
    summary: 'Weekly export batches, LUT 0% GST, corridor slabs.',
    relativePath: 'modules/17-international-weekly-shipping.md',
    group: 'modules',
  },
] as const;

export const ALL_GUIDE_DOCS: readonly GuideDocEntry[] = [
  ...CORE_GUIDE_DOCS,
  ...MODULE_GUIDE_DOCS,
];

const DOC_BY_SLUG = new Map<string, GuideDocEntry>(ALL_GUIDE_DOCS.map((d) => [d.slug, d]));
const DOC_BY_REL_PATH = new Map<string, GuideDocEntry>(
  ALL_GUIDE_DOCS.map((d) => [d.relativePath.toLowerCase(), d]),
);

const DOCS_ROOT = path.resolve(process.cwd(), 'docs');

export interface GuideHeading {
  level: number;
  text: string;
  id: string;
}

export function slugifyHeading(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/`[^`]*`/g, (m) => m.slice(1, -1))
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 64) || 'section'
  );
}

export function extractGuideHeadings(markdown: string): GuideHeading[] {
  const headings: GuideHeading[] = [];
  const usedIds = new Map<string, number>();
  let inFence = false;

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = /^(#{2,3})\s+(.+)$/.exec(line);
    if (!match) continue;
    const level = match[1]!.length;
    const text = match[2]!
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .trim();
    const baseId = slugifyHeading(text);
    const seen = usedIds.get(baseId) ?? 0;
    usedIds.set(baseId, seen + 1);
    headings.push({
      level,
      text,
      id: seen === 0 ? baseId : `${baseId}-${seen + 1}`,
    });
  }
  return headings;
}

export function getGuideDocEntry(slug?: string | null): GuideDocEntry {
  const normalized = (slug ?? '').trim().toLowerCase();
  return DOC_BY_SLUG.get(normalized) ?? CORE_GUIDE_DOCS[0]!;
}

/**
 * Resolves a Markdown link href inside a guide document.
 * - Links to other allowlisted docs rewrite to `/admin/guide?doc=<slug>`.
 * - Links to in-app routes (`/admin/...`, `/staff/...`, etc.) stay as internal app links.
 * - External `https://` links stay external.
 * - Non-doc repository source links (`../src/...`, `../AGENTS.md`) return `{ type: 'code_ref' }`.
 */
export function resolveGuideLink(
  rawHref: string,
  currentEntry: GuideDocEntry,
):
  | { type: 'internal'; href: string }
  | { type: 'external'; href: string }
  | { type: 'code_ref'; label: string } {
  const href = rawHref.trim();
  if (!href) return { type: 'code_ref', label: '' };
  if (href.startsWith('#')) {
    return { type: 'internal', href };
  }
  if (/^https?:\/\//i.test(href)) {
    return { type: 'external', href };
  }
  if (href.startsWith('/')) {
    return { type: 'internal', href };
  }

  const [pathPart, hashPart] = href.split('#');
  const decodedPath = decodeURIComponent(pathPart ?? '');
  const currentDir = path.posix.dirname(currentEntry.relativePath);
  const joined = path.posix.normalize(
    currentDir === '.' ? decodedPath : path.posix.join(currentDir, decodedPath),
  );
  const cleaned = joined.replace(/^docs\//i, '').toLowerCase();
  const matched = DOC_BY_REL_PATH.get(cleaned);
  if (matched) {
    return {
      type: 'internal',
      href: `/admin/guide?doc=${encodeURIComponent(matched.slug)}${hashPart ? `#${hashPart}` : ''}`,
    };
  }

  return { type: 'code_ref', label: decodedPath };
}

export async function loadGuideDocument(slug?: string | null): Promise<{
  entry: GuideDocEntry;
  content: string;
  headings: GuideHeading[];
}> {
  const entry = getGuideDocEntry(slug);
  const fullPath = path.resolve(DOCS_ROOT, entry.relativePath);
  if (!fullPath.startsWith(`${DOCS_ROOT}${path.sep}`)) {
    throw new Error('Invalid guide document path');
  }
  const content = await readFile(fullPath, 'utf8');
  return {
    entry,
    content,
    headings: extractGuideHeadings(content),
  };
}

export interface GuideSearchHit {
  entry: GuideDocEntry;
  snippet: string;
  matchCount: number;
}

export async function searchGuideDocuments(rawQuery: string): Promise<GuideSearchHit[]> {
  const query = rawQuery.trim().toLowerCase();
  if (query.length < 2) return [];

  const hits: GuideSearchHit[] = [];
  await Promise.all(
    ALL_GUIDE_DOCS.map(async (entry) => {
      try {
        const fullPath = path.resolve(DOCS_ROOT, entry.relativePath);
        const content = await readFile(fullPath, 'utf8');
        const lower = content.toLowerCase();
        const titleMatch =
          entry.title.toLowerCase().includes(query) ||
          entry.summary.toLowerCase().includes(query);
        const firstIdx = lower.indexOf(query);
        if (!titleMatch && firstIdx === -1) return;

        let count = 0;
        let pos = 0;
        while (pos !== -1) {
          pos = lower.indexOf(query, pos);
          if (pos !== -1) {
            count += 1;
            pos += query.length;
          }
        }

        let snippet = entry.summary;
        if (firstIdx !== -1) {
          const start = Math.max(0, firstIdx - 70);
          const end = Math.min(content.length, firstIdx + query.length + 110);
          snippet = content
            .slice(start, end)
            .replace(/\s+/g, ' ')
            .replace(/[#|`*]/g, '')
            .trim();
          if (start > 0) snippet = `…${snippet}`;
          if (end < content.length) snippet = `${snippet}…`;
        }

        hits.push({
          entry,
          snippet,
          matchCount: Math.max(1, count),
        });
      } catch {
        // Ignore unreadable optional docs
      }
    }),
  );

  return hits.sort((a, b) => {
    if (a.entry.group !== b.entry.group) return a.entry.group === 'core' ? -1 : 1;
    return b.matchCount - a.matchCount;
  });
}
