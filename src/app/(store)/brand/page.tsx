import {
  ArrowRight,
  Check,
  Download,
  ExternalLink,
  Flame,
  Leaf,
  Mail,
  ShieldCheck,
  Sprout,
  X,
} from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import {
  BrandColorPalette,
  CopySnippetButton,
  type BrandColorToken,
} from '@/components/store/brand-kit-interactive';
import { BrandQrKit, type BrandQrItem } from '@/components/store/brand-qr-kit';
import {
  buildWhatsAppLink,
  DEFAULT_PAYMENT_SUPPORT_SETTINGS,
  getPaymentSupportSettings,
} from '@/lib/settings/storefront-settings';

export const metadata: Metadata = {
  title: 'Brand Guidelines & Press Kit',
  description:
    'Official First Rain Farms brand identity, logo suite, color palette, typography, editorial photography, and voice guidelines — Life Grows Here, Naturally.',
  alternates: { canonical: '/brand' },
  openGraph: {
    title: 'Brand Guidelines & Press Kit | First Rain Farms',
    description:
      'Logos, color tokens, typography, and brand storytelling guidelines for First Rain Farms — Life Grows Here, Naturally.',
    images: [{ url: 'https://cdn.firstrainfarms.com/banners/about-us-banner.webp' }],
  },
};

const BRAND_PILLARS = [
  {
    icon: Flame,
    eyebrow: 'Pillar 01',
    title: 'Traditional Foods',
    body: 'Small-batch recipes grounded in Indian household craft — cultured bilona cow ghee, wood-pressed village oils, sun-cured pickles, and stone-pounded spices made with patience.',
  },
  {
    icon: Sprout,
    eyebrow: 'Pillar 02',
    title: 'Farm Harvest',
    body: 'Direct partnerships with named Indian village farmers and producer collectives — eliminating opaque middlemen so every pack carries its honest village origin and harvest date.',
  },
  {
    icon: Leaf,
    eyebrow: 'Pillar 03',
    title: "Nature's Goodness",
    body: 'Authentic, minimally handled ingredients harvested in season and packed cleanly — never stretched with artificial preservatives, synthetic colours, or inflated marketing claims.',
  },
];

const LOGO_LOCKUPS = [
  {
    id: 'primary-stacked',
    name: 'Primary Stacked Logo (With Tagline)',
    filename: 'logo-primary-stacked.webp',
    src: '/brand/logos/logo-primary-stacked.webp',
    surfaceClass: 'bg-frf-cream border-frf-forest/12',
    width: 240,
    height: 240,
    imgClass: 'h-40 w-auto',
    usage: 'Product labels, packaging fronts, hero lockups (220–320 px), thank-you cards, and print collateral.',
    notes: 'Includes vintage rain clouds, farmland, village hut, right-aligned FARMS wordmark, and tagline.',
  },
  {
    id: 'primary-stacked-no-tagline',
    name: 'Stacked Logo — No Tagline',
    filename: 'logo-primary-stacked-no-tagline.webp',
    src: '/brand/logos/logo-primary-stacked-no-tagline.webp',
    surfaceClass: 'bg-frf-cream border-frf-forest/12',
    width: 240,
    height: 240,
    imgClass: 'h-40 w-auto',
    usage: 'Compact jar stickers, pouch stamps, small labels, embroidery, and placements where tagline text is too small.',
    notes: 'Full illustrated emblem with right-aligned FARMS wordmark and no tagline.',
  },
  {
    id: 'horizontal-light',
    name: 'Horizontal Wordmark — Light',
    filename: 'logo-horizontal-light.webp',
    src: '/brand/logos/logo-horizontal-light.webp',
    surfaceClass: 'bg-white border-frf-forest/12',
    width: 320,
    height: 80,
    imgClass: 'h-14 w-auto',
    usage: 'Navigation headers (40–60 px tall) on white or Textured Cream surfaces, transactional emails, and GST invoices.',
    notes: 'Compact rain-cloud mark paired with FIRST RAIN FARMS wordmark (no tagline).',
  },
  {
    id: 'horizontal-dark',
    name: 'Horizontal Wordmark — Dark',
    filename: 'logo-horizontal-dark.webp',
    src: '/brand/logos/logo-horizontal-dark.webp',
    surfaceClass: 'bg-frf-forest border-frf-forest',
    width: 320,
    height: 80,
    imgClass: 'h-14 w-auto',
    usage: 'Deep Forest Green headers, dark footers, kraft box bands, and dark editorial banners.',
    notes: 'Inverted Textured Cream and Golden Ochre lockup on #1E3F32.',
  },
  {
    id: 'circular-icon',
    name: 'Circular Emblem Mark',
    filename: 'logo-circular-icon.webp',
    src: '/brand/logos/logo-circular-icon.webp',
    surfaceClass: 'bg-frf-cream border-frf-forest/12',
    width: 160,
    height: 160,
    imgClass: 'h-28 w-28',
    usage: 'Social profile avatars, box tamper seals, QR batch traceability headers, and compact square badges.',
    notes: 'Minimal monsoon cloud, three raindrops, sweeping farmland curves, and sage sprouts.',
  },
];

const APP_ICONS = [
  { name: 'Favicon ICO', detail: 'Multi-size browser tab icon', href: '/favicon.ico', preview: '/favicon-32x32.png' },
  { name: 'Apple Touch Icon', detail: '180 × 180 PNG', href: '/apple-touch-icon.png', preview: '/apple-touch-icon.png' },
  { name: 'PWA App Icon', detail: '512 × 512 PNG', href: '/pwa-icon-512x512.png', preview: '/pwa-icon-192x192.png' },
  { name: 'Open Graph Social Card', detail: '1200 × 630 JPG', href: '/og-social-preview.jpg', preview: '/og-social-preview.jpg' },
];

const COLOR_TOKENS: BrandColorToken[] = [
  {
    name: 'Textured Cream',
    role: 'Surface & Canvas',
    hex: '#F4EEE1',
    rgb: 'rgb(244, 238, 225)',
    cssVar: '--frf-cream',
    usage: 'Paper-warm backgrounds, label bases, subtle section bands, and packaging grounds.',
    swatchClass: 'bg-frf-cream border-b border-frf-forest/10',
  },
  {
    name: 'Deep Forest Green',
    role: 'Primary Brand',
    hex: '#1E3F32',
    rgb: 'rgb(30, 63, 50)',
    cssVar: '--frf-forest',
    usage: 'Primary typography, headings, primary CTAs, dark editorial bands, and checkout surfaces.',
    swatchClass: 'bg-frf-forest',
    lightText: true,
  },
  {
    name: 'Terracotta Brown',
    role: 'Secondary Accent',
    hex: '#A65A38',
    rgb: 'rgb(166, 90, 56)',
    cssVar: '--frf-terracotta',
    usage: 'Section eyebrows, harvest tags, interactive hover states, and warm earthy callouts.',
    swatchClass: 'bg-frf-terracotta',
    lightText: true,
  },
  {
    name: 'Muted Sage Green',
    role: 'Botanical Accent',
    hex: '#6E8473',
    rgb: 'rgb(110, 132, 115)',
    cssVar: '--frf-sage',
    usage: 'Foliage motifs, verification ticks, origin hints, and secondary calm badges.',
    swatchClass: 'bg-frf-sage',
    lightText: true,
  },
  {
    name: 'Golden Ochre',
    role: 'Warm Highlight',
    hex: '#C98A4B',
    rgb: 'rgb(201, 138, 75)',
    cssVar: '--frf-ochre',
    usage: 'Dark-surface highlights, grain & oil motifs, ratings, and subtle golden accents.',
    swatchClass: 'bg-frf-ochre',
    lightText: true,
  },
];

const EDITORIAL_GALLERY = [
  {
    title: 'First Monsoon Over Farmland',
    category: 'Village Story',
    filename: 'village-monsoon-clouds.webp',
    url: 'https://cdn.firstrainfarms.com/story/village-monsoon-clouds.webp',
  },
  {
    title: 'Morning Village Harvest Lane',
    category: 'Village Story',
    filename: 'village-lane-harvest.webp',
    url: 'https://cdn.firstrainfarms.com/story/village-lane-harvest.webp',
  },
  {
    title: 'Traditional Village Preparation',
    category: 'Village Story',
    filename: 'traditional-craft-preparation.webp',
    url: 'https://cdn.firstrainfarms.com/story/traditional-craft-preparation.webp',
  },
  {
    title: 'Dawn Harvest Cart',
    category: 'Village Story',
    filename: 'village-bullock-cart-sunrise.webp',
    url: 'https://cdn.firstrainfarms.com/story/village-bullock-cart-sunrise.webp',
  },
  {
    title: "Nature's Goodness Harvest",
    category: 'Village Story',
    filename: 'nature-goodness-harvest.webp',
    url: 'https://cdn.firstrainfarms.com/story/nature-goodness-harvest.webp',
  },
  {
    title: 'Storefront Hero Banner',
    category: 'Banner',
    filename: 'hero-banner.webp',
    url: 'https://cdn.firstrainfarms.com/banners/hero-banner.webp',
  },
  {
    title: 'About Us Farmland Banner',
    category: 'Banner',
    filename: 'about-us-banner.webp',
    url: 'https://cdn.firstrainfarms.com/banners/about-us-banner.webp',
  },
  {
    title: 'Ghee, Oils & Spices Banner',
    category: 'Category Banner',
    filename: 'category-ghee-oils-spices.webp',
    url: 'https://cdn.firstrainfarms.com/banners/category-ghee-oils-spices.webp',
  },
  {
    title: 'Millets, Produce & Pickles Banner',
    category: 'Category Banner',
    filename: 'category-millets-produce-pickles.webp',
    url: 'https://cdn.firstrainfarms.com/banners/category-millets-produce-pickles.webp',
  },
];

const SHORT_BOILERPLATE =
  'First Rain Farms (FirstRainFarms.com) connects Indian village farmers and traditional food makers directly with families — delivering small-batch village harvests with honest origin and batch traceability. Life Grows Here, Naturally.';

const FULL_BOILERPLATE =
  'First Rain Farms is a direct-from-village Indian food and farming brand built around three pillars: Traditional Foods, Farm Harvest, and Nature’s Goodness. Working closely with verified village farmers and producer collectives across India, First Rain Farms brings small-batch cultured cow ghee, cold-pressed oils, sun-dried spices, unpolished millets, seasonal farm produce, and homemade pickles directly to family kitchens — with clear village provenance, honest harvest dates, and scannable batch traceability on every pack.';

const DO_GUIDELINES = [
  'Lead with the real connection between village farmers, traditional food knowledge, authentic ingredients, and thoughtfully sourced products.',
  'Use Textured Cream (#F4EEE1) and natural kraft-paper warmth with Deep Forest Green (#1E3F32) ink and Terracotta (#A65A38) accents.',
  'Pair Libre Baskerville headings and Lora editorial italics with clean, readable DM Sans body copy.',
  'Use the tagline "Life Grows Here, Naturally." and FirstRainFarms.com consistently on labels, banners, and press material.',
  'Keep product photography natural, sunlit, and grounded in village kitchens, farms, brassware, terracotta, and breathable kraft packaging.',
];

const DONT_GUIDELINES = [
  'Never style First Rain Farms like a generic flash-sale grocery app — avoid neon colors, glossy gradients, or cluttered supermarket starbursts.',
  'Never make unsubstantiated claims ("organic", "A2", "medicinal", "chemical-free", "export-certified") unless backed by verified documentation or lab reports.',
  'Do not stretch, recolor, add drop shadows to, or place the light horizontal logo on dark backgrounds (use the dark lockup instead).',
  'Avoid artificial studio stock props or overly sterile plastic-heavy imagery that disconnects the food from its village origin.',
];

const SECTION_LINKS = [
  { href: '#pillars', label: 'Story & Pillars' },
  { href: '#logos', label: 'Logo Suite' },
  { href: '#colors', label: 'Color Palette' },
  { href: '#typography', label: 'Typography' },
  { href: '#gallery', label: 'Editorial Gallery' },
  { href: '#qr-codes', label: 'QR Kit' },
  { href: '#voice', label: 'Voice & Rules' },
];

export default async function BrandPage() {
  const paymentSupport = await getPaymentSupportSettings();
  const isDefaultWhatsApp =
    paymentSupport.whatsapp_number.replace(/[^\d]/g, '') ===
    DEFAULT_PAYMENT_SUPPORT_SETTINGS.whatsapp_number.replace(/[^\d]/g, '');
  const whatsAppUrl = buildWhatsAppLink(
    paymentSupport.whatsapp_number,
    'Namaste First Rain Farms! I would like to explore your village harvests.',
  );

  const qrItems: BrandQrItem[] = [
    {
      id: 'website',
      eyebrow: 'Primary Packaging QR',
      name: 'FirstRainFarms.com',
      url: 'https://firstrainfarms.com',
      displayUrl: 'firstrainfarms.com',
      filenameBase: 'firstrainfarms-website-qr',
      usage:
        'Best for jar labels, kraft pouches, visiting cards, farm standees, and offline signage introducing First Rain Farms.',
    },
    {
      id: 'shop',
      eyebrow: 'Reorder & Catalog QR',
      name: 'Village Shop Catalog',
      url: 'https://firstrainfarms.com/shop',
      displayUrl: 'firstrainfarms.com/shop',
      filenameBase: 'firstrainfarms-shop-qr',
      usage:
        'Ideal for parcel thank-you inserts, fridge magnets, and seasonal harvest flyers so families can reorder in one scan.',
    },
    {
      id: 'whatsapp',
      eyebrow: 'Customer Desk QR',
      name: 'WhatsApp Farm Desk',
      url: whatsAppUrl,
      displayUrl: paymentSupport.whatsapp_number,
      filenameBase: 'firstrainfarms-whatsapp-qr',
      usage:
        'Great for delivery box cards, bulk gifting brochures, and quick photo support directly on WhatsApp.',
      note: isDefaultWhatsApp
        ? 'Currently using the placeholder WhatsApp number. Update it in /admin/settings and this QR refreshes automatically.'
        : undefined,
    },
  ];

  return (
    <div className="bg-frf-ivory text-frf-forest">
      {/* Editorial Hero */}
      <header className="relative overflow-hidden border-b border-frf-forest/10 bg-frf-forest-deep text-frf-cream">
        <div className="absolute inset-0 opacity-20">
          <Image
            src="https://cdn.firstrainfarms.com/banners/about-us-banner.webp"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-frf-forest-deep via-frf-forest-deep/90 to-frf-forest-deep/75" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-frf-ochre">
                Brand Guidelines &amp; Press Kit
              </p>
              <h1 className="mt-3 font-heading text-3xl font-bold leading-tight text-frf-cream sm:text-5xl">
                First Rain Farms
              </h1>
              <p className="mt-3 font-accent text-xl italic text-frf-ochre sm:text-2xl">
                Life Grows Here, Naturally.
              </p>
              <p className="mt-5 max-w-2xl text-sm leading-relaxed text-frf-cream/85 sm:text-base">
                Official visual identity, downloadable logos, color tokens, typography, editorial
                photography, and voice guardrails for journalists, designers, packaging partners,
                and village collaborators.
              </p>

              <nav
                aria-label="Brand guidelines sections"
                className="mt-8 flex flex-wrap gap-2"
              >
                {SECTION_LINKS.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    className="inline-flex min-h-10 items-center rounded-full border border-frf-cream/25 bg-white/10 px-4 text-xs font-semibold text-frf-cream backdrop-blur-xs transition-colors hover:border-frf-ochre hover:bg-frf-ochre hover:text-frf-forest-deep"
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </div>

            <div className="hidden lg:col-span-4 lg:flex lg:justify-end">
              <div className="flex flex-col items-center rounded-3xl border border-frf-cream/15 bg-frf-cream p-8 text-center shadow-2xl">
                <Image
                  src="/brand/logos/logo-primary-stacked.webp"
                  alt="First Rain Farms primary stacked logo"
                  width={220}
                  height={220}
                  className="h-44 w-auto"
                />
                <span className="mt-4 font-mono text-[11px] font-semibold uppercase tracking-widest text-frf-forest/65">
                  FirstRainFarms.com
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-20 px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        {/* 1. Brand North Star & Three Pillars */}
        <section id="pillars" className="scroll-mt-24 space-y-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-frf-terracotta">
              01 · Identity &amp; Mission
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Our Brand North Star
            </h2>
          </div>

          <blockquote className="rounded-3xl border border-frf-terracotta/25 bg-frf-cream p-6 sm:p-9">
            <p className="font-heading text-lg leading-relaxed text-frf-forest sm:text-2xl">
              &ldquo;First Rain Farms is never meant to feel like just another online grocery store.
              Every catalog page, photograph, and package exists to honour the connection between{' '}
              <span className="text-frf-terracotta">village farmers</span>,{' '}
              <span className="text-frf-terracotta">traditional food knowledge</span>,{' '}
              <span className="text-frf-terracotta">authentic ingredients</span>, and thoughtfully
              sourced food.&rdquo;
            </p>
          </blockquote>

          <div className="grid gap-5 md:grid-cols-3">
            {BRAND_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <article
                  key={pillar.title}
                  className="flex flex-col rounded-2xl border border-frf-forest/12 bg-white p-6 shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-frf-terracotta">
                      {pillar.eyebrow}
                    </span>
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-frf-cream text-frf-forest">
                      <Icon className="h-5 w-5" />
                    </span>
                  </div>
                  <h3 className="mt-4 font-heading text-lg font-bold text-frf-forest">
                    {pillar.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-frf-forest/80">{pillar.body}</p>
                </article>
              );
            })}
          </div>

          {/* Copyable Press Boilerplate */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="flex flex-col justify-between rounded-2xl border border-frf-forest/12 bg-white p-6 shadow-2xs">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-heading text-sm font-bold text-frf-forest">
                    Short Boilerplate (One-Liner)
                  </h3>
                  <CopySnippetButton value={SHORT_BOILERPLATE} label="Copy" />
                </div>
                <p className="mt-3 text-sm leading-relaxed text-frf-forest/80">
                  {SHORT_BOILERPLATE}
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-frf-forest/12 bg-white p-6 shadow-2xs">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-heading text-sm font-bold text-frf-forest">
                    Editorial / Press Paragraph
                  </h3>
                  <CopySnippetButton value={FULL_BOILERPLATE} label="Copy" />
                </div>
                <p className="mt-3 text-sm leading-relaxed text-frf-forest/80">
                  {FULL_BOILERPLATE}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Logo Suite */}
        <section id="logos" className="scroll-mt-24 space-y-8 border-t border-frf-forest/10 pt-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-frf-terracotta">
                02 · Logo System
              </p>
              <h2 className="mt-2 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
                Official Logo Suite &amp; Marks
              </h2>
              <p className="mt-2 text-sm text-frf-forest/75">
                Always preserve generous clear space around the emblem equal to the height of the
                rain cloud, and choose the light or dark horizontal lockup to match your background.
              </p>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {LOGO_LOCKUPS.map((logo) => (
              <div
                key={logo.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-frf-forest/12 bg-white shadow-2xs"
              >
                <div
                  className={`flex min-h-56 items-center justify-center border-b p-8 ${logo.surfaceClass}`}
                >
                  <Image
                    src={logo.src}
                    alt={logo.name}
                    width={logo.width}
                    height={logo.height}
                    className={logo.imgClass}
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-heading text-base font-bold text-frf-forest">
                        {logo.name}
                      </h3>
                      <code className="rounded bg-frf-cream px-2 py-0.5 text-[11px] text-frf-forest/80">
                        {logo.filename}
                      </code>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-frf-forest/80">{logo.usage}</p>
                    <p className="mt-1.5 text-[11px] text-frf-forest/60">{logo.notes}</p>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2 pt-3">
                    <a
                      href={logo.src}
                      download={logo.filename}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download WebP
                    </a>
                    <a
                      href={logo.src}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open Full Size
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* App Icons & OG Preview */}
          <div className="rounded-2xl border border-frf-forest/12 bg-white p-5 sm:p-6">
            <h3 className="font-heading text-sm font-bold text-frf-forest">
              Favicons, App Icons &amp; Social Preview
            </h3>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {APP_ICONS.map((icon) => (
                <a
                  key={icon.name}
                  href={icon.href}
                  download
                  className="group flex items-center gap-3 rounded-xl border border-frf-forest/10 bg-frf-cream/40 p-3 transition-colors hover:border-frf-terracotta/50 hover:bg-frf-cream"
                >
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-frf-forest/10 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={icon.preview}
                      alt={icon.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-frf-forest group-hover:text-frf-terracotta">
                      {icon.name}
                    </p>
                    <p className="text-[11px] text-frf-forest/65">{icon.detail}</p>
                  </div>
                  <Download className="h-4 w-4 shrink-0 text-frf-forest/45 group-hover:text-frf-terracotta" />
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Color Palette */}
        <section id="colors" className="scroll-mt-24 space-y-8 border-t border-frf-forest/10 pt-14">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-frf-terracotta">
              03 · Color Palette
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Earthy Village &amp; Monsoon Palette
            </h2>
            <p className="mt-2 text-sm text-frf-forest/75">
              Rooted in rain-washed forest foliage, wet terracotta soil, parchment cream, and warm
              harvest ochre.
            </p>
          </div>

          <BrandColorPalette colors={COLOR_TOKENS} />
        </section>

        {/* 4. Typography */}
        <section
          id="typography"
          className="scroll-mt-24 space-y-8 border-t border-frf-forest/10 pt-14"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-frf-terracotta">
              04 · Typography
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Type Hierarchy &amp; Pairing
            </h2>
            <p className="mt-2 text-sm text-frf-forest/75">
              Classic editorial serifs give our heritage story warmth and permanence, balanced by a
              clean, crisp sans-serif for shopping clarity on small Android screens.
            </p>
          </div>

          <div className="divide-y divide-frf-forest/10 overflow-hidden rounded-3xl border border-frf-forest/12 bg-white shadow-2xs">
            <div className="grid gap-4 p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-4">
                <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-frf-terracotta">
                  Display &amp; Headings
                </span>
                <p className="mt-1 font-heading text-lg font-bold text-frf-forest">
                  Libre Baskerville
                </p>
                <p className="mt-1 text-xs text-frf-forest/65">
                  Weights 400, 700 · Page titles, wordmark, product names, editorial headings.
                </p>
              </div>
              <div className="lg:col-span-8">
                <p className="font-heading text-2xl font-bold leading-snug text-frf-forest sm:text-4xl">
                  From Indian Village Soil to Your Family Kitchen
                </p>
              </div>
            </div>

            <div className="grid gap-4 p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-4">
                <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-frf-terracotta">
                  Editorial Accent Serif
                </span>
                <p className="mt-1 font-accent text-lg font-semibold italic text-frf-forest">
                  Lora
                </p>
                <p className="mt-1 text-xs text-frf-forest/65">
                  Weights 400, 600 (Italic) · Taglines, captions, village origin callouts, quotes.
                </p>
              </div>
              <div className="lg:col-span-8">
                <p className="font-accent text-xl italic leading-relaxed text-frf-terracotta sm:text-2xl">
                  Life Grows Here, Naturally. — FirstRainFarms.com
                </p>
              </div>
            </div>

            <div className="grid gap-4 p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-4">
                <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-frf-terracotta">
                  Body &amp; Interface
                </span>
                <p className="mt-1 text-lg font-bold text-frf-forest">DM Sans</p>
                <p className="mt-1 text-xs text-frf-forest/65">
                  Weights 400, 500, 700 · Descriptions, navigation, buttons, prices, batch records.
                </p>
              </div>
              <div className="lg:col-span-8 space-y-2">
                <p className="text-sm leading-relaxed text-frf-forest/85 sm:text-base">
                  Every lot is sourced directly from named Indian village farming families and
                  producer collectives, packed fresh in protective jars or kraft sleeves, and marked
                  with its exact harvest date and batch code.
                </p>
                <p className="font-mono text-xs text-frf-forest/65">
                  0123456789 · ₹150 · ₹549 · Batch FRF-2612A · Tabular Numerals
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Editorial Photography & CDN Gallery */}
        <section
          id="gallery"
          className="scroll-mt-24 space-y-8 border-t border-frf-forest/10 pt-14"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-frf-terracotta">
              05 · Visual World &amp; Press Photography
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Village Story &amp; Campaign Assets
            </h2>
            <p className="mt-2 text-sm text-frf-forest/75">
              Approved full-bleed WebP visuals hosted on our public CDN (
              <code className="rounded bg-frf-cream px-1.5 py-0.5 text-xs">
                cdn.firstrainfarms.com
              </code>
              ) for editorial features, banners, and village storytelling.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {EDITORIAL_GALLERY.map((asset) => (
              <figure
                key={asset.filename}
                className="group overflow-hidden rounded-2xl border border-frf-forest/12 bg-white shadow-2xs transition-shadow hover:shadow-md"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-frf-cream">
                  <Image
                    src={asset.url}
                    alt={asset.title}
                    fill
                    sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 30vw"
                    className="object-cover object-center transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <span className="absolute left-2.5 top-2.5 rounded-md bg-frf-forest/85 px-2 py-0.5 text-[10px] font-semibold text-frf-cream backdrop-blur-xs">
                    {asset.category}
                  </span>
                </div>
                <figcaption className="flex items-center justify-between gap-2 p-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-frf-forest">{asset.title}</p>
                    <p className="truncate font-mono text-[10px] text-frf-forest/55">
                      {asset.filename}
                    </p>
                  </div>
                  <a
                    href={asset.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${asset.title}`}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-frf-forest/15 bg-frf-cream/50 text-frf-forest transition-colors hover:border-frf-terracotta hover:bg-frf-terracotta hover:text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* 6. Print & Packaging QR Codes */}
        <section
          id="qr-codes"
          className="scroll-mt-24 space-y-8 border-t border-frf-forest/10 pt-14"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-frf-terracotta">
              06 · Print &amp; Packaging QR Codes
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              Scannable Brand QR Kit
            </h2>
            <p className="mt-2 text-sm text-frf-forest/75">
              Ready-to-print Deep Forest Green QR codes for kraft pouches, glass jar labels, parcel
              thank-you cards, and village stall signage. Download high-res PNGs (with centered
              emblem) or clean vector SVGs for printers.
            </p>
          </div>

          <BrandQrKit items={qrItems} />
        </section>

        {/* 7. Brand Voice, Visual Do's & Don'ts & Honest Claims */}
        <section id="voice" className="scroll-mt-24 space-y-8 border-t border-frf-forest/10 pt-14">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-frf-terracotta">
              07 · Voice, Copy &amp; Visual Guardrails
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold text-frf-forest sm:text-3xl">
              How First Rain Farms Speaks &amp; Appears
            </h2>
            <p className="mt-2 text-sm text-frf-forest/75">
              Our voice is natural, earthy, calm, warm, and trustworthy — letting real village
              provenance speak louder than hype.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-frf-sage/35 bg-white p-6 shadow-2xs">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-frf-sage/15 text-frf-forest">
                  <Check className="h-4 w-4" />
                </span>
                <h3 className="font-heading text-base font-bold text-frf-forest">Do</h3>
              </div>
              <ul className="mt-4 space-y-3 text-sm leading-relaxed text-frf-forest/85">
                {DO_GUIDELINES.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-frf-sage" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-frf-terracotta/25 bg-white p-6 shadow-2xs">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-frf-terracotta/12 text-frf-terracotta">
                  <X className="h-4 w-4" />
                </span>
                <h3 className="font-heading text-base font-bold text-frf-forest">Don&apos;t</h3>
              </div>
              <ul className="mt-4 space-y-3 text-sm leading-relaxed text-frf-forest/85">
                {DONT_GUIDELINES.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <X className="mt-1 h-4 w-4 shrink-0 text-frf-terracotta" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex items-start gap-3.5 rounded-2xl border border-frf-forest/12 bg-frf-cream/70 p-5 text-xs leading-relaxed text-frf-forest/85 sm:text-sm">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-frf-terracotta" />
            <p>
              <strong>Honest Labeling Commitment:</strong> First Rain Farms operates as the sole
              Seller of Record under platform FSSAI compliance. Claims such as <em>organic</em>,{' '}
              <em>A2</em>, <em>medicinal</em>, <em>chemical-free</em>, or <em>export-certified</em>{' '}
              are used only when backed by verified batch certificates or lab reports.
            </p>
          </div>
        </section>

        {/* Closing Press & Print Masters CTA */}
        <section className="overflow-hidden rounded-3xl bg-frf-forest px-6 py-10 text-frf-cream sm:px-10 sm:py-12">
          <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-frf-ochre">
                Print Packaging &amp; Press Inquiries
              </p>
              <h2 className="mt-2 font-heading text-2xl font-bold text-frf-cream">
                Need print-ready packaging masters or high-res press files?
              </h2>
              <p className="mt-2 text-sm text-frf-cream/80">
                Reach out for print-resolution label templates, thank-you card artwork, or media
                interviews with our founding team and village producer collectives.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/contact"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-frf-ochre px-6 text-xs font-bold text-frf-forest-deep transition-colors hover:bg-frf-cream"
              >
                <Mail className="h-4 w-4" />
                Contact Press &amp; Brand Team
              </Link>
              <Link
                href="/our-villages"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-frf-cream/30 px-5 text-xs font-semibold text-frf-cream transition-colors hover:border-frf-cream hover:bg-white/10"
              >
                Explore Our Villages
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
