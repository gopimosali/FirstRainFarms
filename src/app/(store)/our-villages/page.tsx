import { and, asc, eq, gte, isNull } from 'drizzle-orm';
import {
  ArrowDown,
  ArrowRight,
  ChevronDown,
  Flame,
  Handshake,
  Leaf,
  MapPin,
  QrCode,
  ShieldCheck,
  Sprout,
  Sun,
} from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { IndiaVillageMap } from '@/components/store/villages/india-village-map';
import { PackTraceExplainer } from '@/components/store/villages/pack-trace-explainer';
import { ScrollReveal } from '@/components/store/villages/scroll-reveal';
import { SoilToKitchenJourney } from '@/components/store/villages/soil-to-kitchen-journey';
import {
  type VerifiedVillagePartner,
  type VillageProductPreview,
} from '@/components/store/villages/types';
import { getActiveCategories, getAllApprovedProducts } from '@/lib/catalog/queries';
import { getDb, schema } from '@/lib/db';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { getTodayIstIso } from '@/lib/time/ist';

export const revalidate = 600;

export const metadata: Metadata = {
  title: 'Our Villages — Stories of Indian Farmers & Traditional Food Craft',
  description:
    'Discover the villages, traditional food knowledge, and farming families behind First Rain Farms. Explore how authentic Indian ingredients travel from soil to kitchen.',
  openGraph: {
    title: 'Our Villages — First Rain Farms',
    description:
      'Every village has a story. Explore traditional Indian food practices, farming communities, and transparent batch traceability.',
    images: [{ url: '/brand/banners/about-us-banner.webp', width: 1408, height: 768 }],
  },
};

const TRADITIONAL_PRACTICES = [
  {
    eyebrow: 'Traditional Dairy Craft',
    title: 'Cultured Whole-Curd Churning',
    summary:
      'In village homes, ghee does not begin with factory-separated cream. Whole milk is gently boiled, cultured overnight into thick curd, and hand-churned into butter before slow simmering.',
    insight:
      'Slow simmering over a steady flame develops a nutty, granular texture and deep golden aroma that rapid industrial heating flattens.',
  },
  {
    eyebrow: 'Cold-Pressed Oils',
    title: 'Slow Wooden-Mill Pressing',
    summary:
      'Oilseeds like groundnut and sesame are pressed slowly at ambient temperature in traditional wooden ghani mills rather than extracted with high-heat chemical solvents.',
    insight:
      'Keeping extraction temperatures low preserves the seed’s natural fragrance, warm colour, and unadulterated flavour — no bleaching or deodorising needed.',
  },
  {
    eyebrow: 'Sun & Stone Craft',
    title: 'Open-Sun Curing & Slow Milling',
    summary:
      'Whole turmeric rhizomes, crimson chillies, raw summer mangoes, and drumstick leaves are cured naturally under village sunlight and ground in cool, small batches.',
    insight:
      'High-speed industrial grinders generate friction heat that burns off natural volatile oils. Slow small-batch milling keeps every spice vibrant and fragrant.',
  },
] as const;

const PILLAR_EDITORIALS = [
  {
    id: 'traditional-foods',
    eyebrow: 'Pillar 01 · Traditional Foods',
    title: 'Recipes refined over generations of village kitchens',
    story:
      'From slow-simmered cow ghee and wood-pressed cooking oils to sun-cured pickles and aromatic spice podis, these are the foundational flavours Indian families trust every day — made the patient way, without shortcuts.',
    regionConnection:
      'Shaped by regional climates: sunny plains ideal for drying spices and pickles, alongside pastoral households preserving time-honoured dairy craft.',
    image: '/brand/banners/category-ghee-oils-spices.webp',
    imageAlt:
      'Cloth-tied jar of golden cow ghee, cold-pressed oil bottle, and terracotta bowls of turmeric and red chillies',
    categorySlugs: [
      'ghee-and-dairy',
      'cold-pressed-oils',
      'spices-and-masalas',
      'pickles-and-chutneys',
    ],
    icon: Flame,
  },
  {
    id: 'farm-harvest',
    eyebrow: 'Pillar 02 · Farm Harvest',
    title: 'Crops that follow the monsoon, not a warehouse schedule',
    story:
      'Hardy dryland millets, stone-milled flours, native pulses, and fresh seasonal farm produce belong to specific months of the Indian agricultural calendar. We celebrate harvests when they are naturally abundant.',
    regionConnection:
      'Rain-fed red and black soils across South and Central India sustain resilient millets, grains, and seasonal orchards with rich natural character.',
    image: '/brand/banners/category-millets-produce-pickles.webp',
    imageAlt:
      'Terracotta bowls of unpolished millets, woven basket of fresh village vegetables, raw mangoes, and homemade pickle',
    categorySlugs: [
      'grains-and-millets',
      'flours-and-food-mixes',
      'fresh-farm-produce',
      'traditional-snacks-and-sweets',
    ],
    icon: Sun,
  },
  {
    id: 'natures-goodness',
    eyebrow: 'Pillar 03 · Nature’s Goodness',
    title: 'Clean, minimally processed ingredients — nothing hidden',
    story:
      'Shade-dried moringa and herbal leaf powders, natural sweeteners like palm jaggery and honey, wholesome seeds, and farm-grown infusions bring pure nourishment straight from plant and grove to your pantry.',
    regionConnection:
      'Grown in sunlit homesteads, forest edges, and shaded groves where careful drying preserves natural green pigment, sweetness, and aroma.',
    image: '/brand/story/nature-goodness-harvest.webp',
    imageAlt:
      'Clay bowl of vibrant green moringa leaf powder with fresh drumstick leaves, glass jar of amber honey, palm jaggery, and sesame seeds on handloom cotton',
    categorySlugs: [
      'natural-sweeteners',
      'herbal-and-leaf-powders',
      'nuts-seeds-and-dry-fruits',
      'coffee-tea-and-infusions',
    ],
    icon: Leaf,
  },
] as const;

const COMMUNITY_COMMITMENTS = [
  {
    icon: Handshake,
    title: 'Direct Farmer Relationships',
    body: 'We partner directly with village farming families and local food makers. First Rain Farms handles packaging, safety checks, and delivery so producers can focus on craft rather than middlemen.',
  },
  {
    icon: ShieldCheck,
    title: 'In-Person Vetting & Active Safety Gates',
    body: 'Every partner is reviewed before joining our catalog, with valid FSSAI registration tracked continuously. If a license ever lapses, our system automatically pauses checkout until renewed.',
  },
  {
    icon: Sprout,
    title: 'Fair, Dependable Farm-Gate Pay',
    body: 'Cutting out multi-layer wholesale brokers lets village families earn predictable, dignified compensation for small-batch work instead of being squeezed by bulk commodity rates.',
  },
  {
    icon: QrCode,
    title: 'Honest Labels, Zero Unproven Claims',
    body: 'We never stamp “organic”, “A2”, or “chemical-free” onto a jar unless verified certification backs that exact batch. Every pack shares real village origin, harvest timing, and QR traceability.',
  },
] as const;

const SECONDARY_QA = [
  {
    q: 'Why are some village harvests only available in certain months?',
    a: 'Real agriculture follows rainfall and temperature. When a village harvest finishes, we wait for the next true harvest rather than sourcing anonymous mixed stock from commercial markets.',
  },
  {
    q: 'Are all First Rain Farms products certified organic?',
    a: 'No — and we prefer complete honesty over buzzwords. Whenever a specific batch carries verified certification or lab testing, we state it clearly on that product page. Otherwise, we share the real village origin and preparation method plainly.',
  },
  {
    q: 'How can a village farmer or women-led kitchen partner with First Rain Farms?',
    a: 'We onboard new partners carefully after in-person visits and food-safety verification. Reach out through our Contact page to introduce a farming family or village collective.',
  },
] as const;

async function getVerifiedPartnersWithProducts(): Promise<VerifiedVillagePartner[]> {
  try {
    const db = getDb();
    const todayIst = getTodayIstIso();

    const [vendorRows, productVendorRows, approvedProducts] = await Promise.all([
      db
        .select({
          id: schema.vendors.id,
          slug: schema.vendors.slug,
          businessName: schema.vendors.businessName,
          village: schema.vendors.village,
          district: schema.vendors.district,
          state: schema.vendors.state,
          stateCode: schema.vendors.stateCode,
          originStory: schema.vendors.originStoryMd,
          heroImageUrl: schema.vendors.heroImageUrl,
        })
        .from(schema.vendors)
        .where(
          and(eq(schema.vendors.status, 'ACTIVE'), gte(schema.vendors.fssaiExpiresAt, todayIst)),
        )
        .orderBy(asc(schema.vendors.businessName)),
      db
        .select({
          productId: schema.products.id,
          vendorId: schema.products.vendorId,
        })
        .from(schema.products)
        .where(
          and(
            eq(schema.products.approvalStatus, 'APPROVED'),
            isNull(schema.products.deletedAt),
          ),
        ),
      getAllApprovedProducts(),
    ]);

    const vendorIdByProductId = new Map(
      productVendorRows.map((row) => [row.productId, row.vendorId]),
    );

    const productsByVendor = new Map<string, VillageProductPreview[]>();
    for (const p of approvedProducts) {
      const vendorId = vendorIdByProductId.get(p.id);
      if (!vendorId) continue;
      const prices = p.variants.map((v) => v.salePricePaise).filter((n) => n > 0);
      const preview: VillageProductPreview = {
        id: p.id,
        slug: p.slug,
        title: p.title,
        categoryName: p.categoryName,
        categorySlug: p.categorySlug,
        imageUrl: p.imageUrls[0] ?? null,
        minPricePaise: prices.length > 0 ? Math.min(...prices) : null,
        villageOrigin: p.villageOrigin,
      };
      const list = productsByVendor.get(vendorId) ?? [];
      list.push(preview);
      productsByVendor.set(vendorId, list);
    }

    return vendorRows.map((v) => ({
      ...v,
      products: productsByVendor.get(v.id) ?? [],
    }));
  } catch {
    return [];
  }
}

export default async function OurVillagesPage() {
  const [partners, activeCategories, approvedProducts] = await Promise.all([
    getVerifiedPartnersWithProducts(),
    getActiveCategories(),
    getAllApprovedProducts().catch(() => []),
  ]);

  const categoryMap = new Map(activeCategories.map((c) => [c.slug, c.name]));

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    name: 'Our Villages — First Rain Farms',
    url: 'https://firstrainfarms.com/our-villages',
    description:
      'Discover the Indian villages, traditional food knowledge, and farming families behind First Rain Farms.',
  };

  return (
    <article className="bg-frf-ivory text-frf-forest">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />

      {/* ===================================================================
          SECTION 1: HERO — EVERY VILLAGE HAS A STORY
         =================================================================== */}
      <header className="relative overflow-hidden bg-frf-forest-deep text-frf-cream">
        <div className="relative min-h-[76vh] w-full sm:min-h-[82vh] lg:min-h-[86vh]">
          <Image
            src="/brand/banners/about-us-banner.webp"
            alt="Sunlit Indian village farmland after monsoon rain with terracotta soil, coconut palms, and a traditional tiled home"
            fill
            priority
            quality={92}
            sizes="100vw"
            className="object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-frf-forest-deep/92 via-frf-forest-deep/45 to-frf-forest-deep/25" />

          <div className="relative mx-auto flex min-h-[76vh] max-w-7xl flex-col justify-end px-5 pt-28 pb-12 sm:min-h-[82vh] sm:px-8 sm:pb-16 lg:min-h-[86vh] lg:px-10 lg:pb-20">
            <div className="max-w-3xl">
              <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.26em] text-frf-ochre">
                <span className="h-px w-8 bg-frf-ochre/70" />
                First Rain Farms · Village Journal
              </p>

              <h1 className="mt-4 font-heading text-4xl font-bold leading-[1.12] tracking-tight text-white sm:text-5xl lg:text-[62px]">
                Every Village Has a{' '}
                <span className="font-accent font-normal italic text-frf-cream">Story.</span>
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-frf-cream/90 sm:text-lg">
                Long before food arrived in supermarket aisles, it belonged to a season, a soil, and
                a family who knew its craft by heart. Scroll through the villages, traditions, and
                people that shape every First Rain Farms harvest.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-6">
                <a
                  href="#the-people"
                  className="inline-flex min-h-12 items-center gap-2.5 rounded-full bg-frf-cream px-6 text-sm font-semibold text-frf-forest transition-colors hover:bg-white"
                >
                  Begin the Story
                  <ArrowDown className="h-4 w-4 text-frf-terracotta" />
                </a>
                <Link
                  href="/shop"
                  className="inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-frf-cream/90 underline decoration-frf-ochre/60 underline-offset-4 transition-colors hover:text-white"
                >
                  Explore Live Harvests
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ===================================================================
          SECTION 2: THE PEOPLE BEHIND OUR FOOD
         =================================================================== */}
      <section
        id="the-people"
        aria-labelledby="people-heading"
        className="mx-auto max-w-7xl scroll-mt-20 px-5 py-20 sm:px-8 sm:py-24 lg:px-10 lg:py-28"
      >
        <ScrollReveal>
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-16">
            <div className="lg:col-span-6">
              <figure className="overflow-hidden rounded-3xl border border-frf-forest/10 bg-frf-cream shadow-[0_24px_60px_-30px_rgba(30,63,50,0.28)]">
                <div className="relative aspect-[4/3] w-full">
                  <Image
                    src="/brand/story/village-farmers-portrait.webp"
                    alt="South Indian farming couple standing on a traditional village veranda in morning light holding woven baskets of turmeric and golden grain"
                    fill
                    sizes="(max-width: 1024px) 100vw, 48vw"
                    className="object-cover"
                  />
                </div>
                <figcaption className="border-t border-frf-forest/10 bg-white px-5 py-3.5 text-xs leading-relaxed text-frf-forest/65">
                  Editorial portrait celebrating India’s small-hold village farming families.
                  {partners.length > 0
                    ? ' Verified partner profiles appear directly below.'
                    : ' Individual verified partner portraits appear below as each farm completes onboarding.'}
                </figcaption>
              </figure>
            </div>

            <div className="lg:col-span-6">
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-frf-terracotta">
                01 · The People Behind Our Food
              </p>
              <h2
                id="people-heading"
                className="mt-3 font-heading text-3xl font-bold leading-tight text-frf-forest sm:text-4xl"
              >
                Real kitchens, real harvests — never an anonymous supply chain.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-frf-forest/80">
                Behind every jar of ghee, bottle of cold-pressed oil, or pouch of sun-dried turmeric
                is a household that wakes before sunrise — tending cattle, turning drying mats in
                the noon heat, and judging readiness by aroma rather than a factory timer.
              </p>
              <p className="mt-4 text-base leading-relaxed text-frf-forest/80">
                Most food brands erase the people who actually grew and prepared the food. First
                Rain Farms exists to keep that human bond alive — connecting village families with
                homes across India and abroad who value authentic, unhurried food.
              </p>

              <dl className="mt-8 grid grid-cols-2 gap-5 border-t border-frf-forest/12 pt-6">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-frf-forest/55">
                    Sourcing Model
                  </dt>
                  <dd className="mt-1 font-heading text-lg font-bold text-frf-forest">
                    Direct Village Partners
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-frf-forest/55">
                    Batch Size
                  </dt>
                  <dd className="mt-1 font-heading text-lg font-bold text-frf-forest">
                    Small Seasonal Runs
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </ScrollReveal>

        {/* Live Verified Partner Stories (Real Database Records Only) */}
        <ScrollReveal delayMs={100} className="mt-16">
          {partners.length > 0 ? (
            <div>
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-frf-forest/12 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-frf-sage">
                    Verified Active Partners
                  </p>
                  <h3 className="mt-1 font-heading text-2xl font-bold text-frf-forest">
                    Farming Families &amp; Kitchens Currently Live
                  </h3>
                </div>
                <span className="text-xs font-medium text-frf-forest/65">
                  {partners.length} active FSSAI-verified{' '}
                  {partners.length === 1 ? 'partner' : 'partners'}
                </span>
              </div>

              <div
                className={`mt-8 grid gap-6 ${
                  partners.length === 1 ? 'max-w-4xl' : 'md:grid-cols-2'
                }`}
              >
                {partners.map((partner) => (
                  <div
                    key={partner.id}
                    className="overflow-hidden rounded-3xl border border-frf-forest/12 bg-white shadow-xs"
                  >
                    {partner.heroImageUrl && (
                      <div className="relative aspect-[16/9] w-full bg-frf-cream">
                        <Image
                          src={partner.heroImageUrl}
                          alt={`${partner.businessName} — ${partner.village}, ${partner.state}`}
                          fill
                          sizes="(max-width: 768px) 100vw, 45vw"
                          className="object-cover"
                        />
                      </div>
                    )}
                    <div className="p-6 sm:p-8">
                      <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-frf-terracotta">
                        <MapPin className="h-3.5 w-3.5" />
                        {partner.village} · {partner.district}, {partner.state}
                      </p>
                      <h4 className="mt-2 font-heading text-2xl font-bold text-frf-forest">
                        {partner.businessName}
                      </h4>
                      <p className="mt-3 text-sm leading-relaxed text-frf-forest/80">
                        {partner.originStory ||
                          'Verified village partner crafting small-batch traditional foods directly for First Rain Farms.'}
                      </p>
                      {partner.products.length > 0 && (
                        <div className="mt-5 flex flex-wrap gap-2 border-t border-frf-forest/10 pt-4">
                          {partner.products.slice(0, 3).map((prod) => (
                            <Link
                              key={prod.id}
                              href={`/products/${prod.slug}`}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-frf-forest/15 bg-frf-ivory px-3.5 text-xs font-semibold text-frf-forest transition hover:border-frf-terracotta hover:text-frf-terracotta"
                            >
                              {prod.title}
                              <ArrowRight className="h-3 w-3" />
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-3xl border border-frf-forest/12 bg-frf-cream/70 p-6 sm:p-9">
              <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-8">
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-frf-terracotta">
                    Transparency Note · Partner Onboarding Underway
                  </p>
                  <h3 className="mt-2 font-heading text-2xl font-bold text-frf-forest">
                    We only publish real farmers after visiting in person.
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-frf-forest/80">
                    Rather than inventing fictional village names or generic farmer bios, every
                    partner profile on this page is pulled live from our verified database. As each
                    village family completes food-safety verification and launches their first
                    harvest, their real story and products appear right here.
                  </p>
                </div>
                <div className="lg:col-span-4 lg:text-right">
                  <Link
                    href="/contact"
                    className="inline-flex min-h-12 items-center gap-2 rounded-full border border-frf-forest/25 bg-white px-6 text-xs font-bold text-frf-forest transition hover:border-frf-terracotta hover:text-frf-terracotta"
                  >
                    Introduce a Village Producer
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          )}
        </ScrollReveal>
      </section>

      {/* ===================================================================
          SECTION 3: THE KNOWLEDGE PASSED DOWN
         =================================================================== */}
      <section
        id="knowledge"
        aria-labelledby="knowledge-heading"
        className="border-y border-frf-forest/10 bg-frf-cream/65 py-20 sm:py-24 lg:py-28"
      >
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
          <ScrollReveal>
            <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-7">
                <p className="text-xs font-bold uppercase tracking-[0.24em] text-frf-terracotta">
                  02 · The Knowledge Passed Down
                </p>
                <h2
                  id="knowledge-heading"
                  className="mt-3 font-heading text-3xl font-bold leading-tight text-frf-forest sm:text-4xl"
                >
                  Traditional food wisdom wasn’t invented for speed — it was perfected for taste and
                  nourishment.
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-frf-forest/75 sm:text-base lg:col-span-5">
                Across Indian villages, every ingredient carries generations of practical science:
                when to harvest, how long to sun-cure, and why gentle heat preserves what modern
                refining destroys.
              </p>
            </div>
          </ScrollReveal>

          <ScrollReveal delayMs={80} className="mt-12">
            <div className="grid gap-10 lg:grid-cols-12 lg:items-start lg:gap-12">
              <div className="lg:col-span-5">
                <figure className="overflow-hidden rounded-3xl border border-frf-forest/10 bg-white shadow-sm">
                  <div className="relative aspect-[4/3] w-full">
                    <Image
                      src="/brand/story/traditional-craft-preparation.webp"
                      alt="Hands spreading boiled whole turmeric rhizomes and sun-dried red chillies on a woven bamboo mat beside a traditional grinding stone and clay pots"
                      fill
                      sizes="(max-width: 1024px) 100vw, 40vw"
                      className="object-cover"
                    />
                  </div>
                  <figcaption className="px-5 py-4 text-xs leading-relaxed text-frf-forest/70">
                    Open-sun curing on woven bamboo mats and slow stone-grinding let spices hold
                    their natural oils and warm colour without additives.
                  </figcaption>
                </figure>
              </div>

              <div className="space-y-6 lg:col-span-7">
                {TRADITIONAL_PRACTICES.map((item, idx) => (
                  <div
                    key={item.title}
                    className="rounded-3xl border border-frf-forest/10 bg-white p-6 shadow-2xs sm:p-7"
                  >
                    <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.18em] text-frf-terracotta">
                      <span className="font-mono text-frf-forest/45">0{idx + 1}</span>
                      <span>{item.eyebrow}</span>
                    </div>
                    <h3 className="mt-2 font-heading text-xl font-bold text-frf-forest">
                      {item.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-frf-forest/80">
                      {item.summary}
                    </p>
                    <p className="mt-3.5 border-l-2 border-frf-ochre pl-3.5 font-accent text-xs italic leading-relaxed text-frf-forest/75 sm:text-sm">
                      {item.insight}
                    </p>
                  </div>
                ))}
                <p className="px-1 text-xs text-frf-forest/60">
                  Note: Preparation methods vary by food category and harvest. Each product page
                  describes the exact process used for that specific item.
                </p>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* ===================================================================
          SECTION 4: FROM SOIL TO KITCHEN (SCROLL-DRIVEN JOURNEY)
         =================================================================== */}
      <section
        id="soil-to-kitchen"
        aria-labelledby="journey-heading"
        className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24 lg:px-10 lg:py-28"
      >
        <ScrollReveal>
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-frf-terracotta">
              03 · From Soil to Kitchen
            </p>
            <h2
              id="journey-heading"
              className="mt-3 font-heading text-3xl font-bold leading-tight text-frf-forest sm:text-4xl"
            >
              Five deliberate stages — zero shortcuts along the way.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-frf-forest/75">
              Scroll naturally through how every First Rain Farms harvest moves from rain-fed soil
              to your kitchen shelf.
            </p>
          </div>
        </ScrollReveal>

        <div className="mt-12">
          <SoilToKitchenJourney />
        </div>
      </section>

      {/* ===================================================================
          SECTION 5: DISCOVER WHAT GROWS HERE
         =================================================================== */}
      <section
        id="what-grows-here"
        aria-labelledby="grows-heading"
        className="border-t border-frf-forest/10 bg-white py-20 sm:py-24 lg:py-28"
      >
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
          <ScrollReveal>
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-frf-terracotta">
                04 · Discover What Grows Here
              </p>
              <h2
                id="grows-heading"
                className="mt-3 font-heading text-3xl font-bold leading-tight text-frf-forest sm:text-4xl"
              >
                Three roots connecting India’s villages to everyday family tables.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-frf-forest/75">
                Every food in our catalog belongs to one of three enduring pillars — linking soil,
                season, and traditional craft directly to what you can bring home.
              </p>
            </div>
          </ScrollReveal>

          <div className="mt-14 space-y-16 lg:space-y-24">
            {PILLAR_EDITORIALS.map((pillar, index) => {
              const Icon = pillar.icon;
              const reverse = index % 2 === 1;
              const liveLinks = pillar.categorySlugs
                .filter((slug) => categoryMap.has(slug))
                .map((slug) => ({ slug, name: categoryMap.get(slug)! }));
              const matchingProducts = approvedProducts
                .filter((p) => (pillar.categorySlugs as readonly string[]).includes(p.categorySlug))
                .slice(0, 2);

              return (
                <ScrollReveal key={pillar.id}>
                  <div className="grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-14">
                    <div
                      className={`lg:col-span-6 ${reverse ? 'lg:order-2' : 'lg:order-1'}`}
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-3xl border border-frf-forest/10 bg-frf-cream shadow-[0_20px_50px_-28px_rgba(30,63,50,0.22)]">
                        <Image
                          src={pillar.image}
                          alt={pillar.imageAlt}
                          fill
                          sizes="(max-width: 1024px) 100vw, 48vw"
                          className="object-cover"
                        />
                      </div>
                    </div>

                    <div
                      className={`lg:col-span-6 ${reverse ? 'lg:order-1' : 'lg:order-2'}`}
                    >
                      <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-frf-terracotta">
                        <Icon className="h-4 w-4" />
                        {pillar.eyebrow}
                      </p>
                      <h3 className="mt-2.5 font-heading text-2xl font-bold leading-snug text-frf-forest sm:text-3xl">
                        {pillar.title}
                      </h3>
                      <p className="mt-3.5 text-sm leading-relaxed text-frf-forest/80 sm:text-base">
                        {pillar.story}
                      </p>
                      <p className="mt-3 font-accent text-xs italic leading-relaxed text-frf-forest/70 sm:text-sm">
                        {pillar.regionConnection}
                      </p>

                      {liveLinks.length > 0 && (
                        <div className="mt-6">
                          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-frf-forest/55">
                            Explore Categories
                          </p>
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {liveLinks.map((cat) => (
                              <Link
                                key={cat.slug}
                                href={`/collections/${cat.slug}`}
                                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-frf-forest/15 bg-frf-ivory px-4 text-xs font-semibold text-frf-forest transition hover:border-frf-terracotta hover:bg-white hover:text-frf-terracotta"
                              >
                                {cat.name}
                                <ArrowRight className="h-3.5 w-3.5" />
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}

                      {matchingProducts.length > 0 && (
                        <div className="mt-6 grid gap-3 border-t border-frf-forest/10 pt-5 sm:grid-cols-2">
                          {matchingProducts.map((prod) => (
                            <Link
                              key={prod.id}
                              href={`/products/${prod.slug}`}
                              className="group flex items-center gap-3 rounded-2xl border border-frf-forest/10 bg-frf-ivory/75 p-2.5 transition hover:border-frf-terracotta hover:bg-white"
                            >
                              <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-frf-cream">
                                {prod.imageUrls[0] ? (
                                  <Image
                                    src={prod.imageUrls[0]}
                                    alt={prod.title}
                                    fill
                                    sizes="48px"
                                    className="object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-frf-terracotta">
                                    <Sprout className="h-4 w-4" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-frf-forest group-hover:text-frf-terracotta">
                                  {prod.title}
                                </p>
                                <p className="text-[11px] text-frf-forest/65">
                                  {prod.variants[0]
                                    ? formatInrFromPaise(prod.variants[0].salePricePaise)
                                    : prod.categoryName}
                                </p>
                              </div>
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================
          SECTION 6: EXPLORE OUR VILLAGE MAP
         =================================================================== */}
      <section
        id="village-map"
        aria-labelledby="map-heading"
        className="border-t border-frf-forest/10 bg-frf-ivory py-20 sm:py-24 lg:py-28"
      >
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
          <ScrollReveal>
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-frf-terracotta">
                05 · Explore Our Village Map
              </p>
              <h2
                id="map-heading"
                className="mt-3 font-heading text-3xl font-bold leading-tight text-frf-forest sm:text-4xl"
              >
                Every region of India carries its own soil, season, and craft.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-frf-forest/75">
                Tap a pin on the map to explore verified partner locations and India’s diverse
                regional food-craft traditions inline — without losing your place.
              </p>
            </div>
          </ScrollReveal>

          <ScrollReveal delayMs={80} className="mt-10">
            <IndiaVillageMap partners={partners} />
          </ScrollReveal>
        </div>
      </section>

      {/* ===================================================================
          SECTION 7: OUR COMMITMENT TO VILLAGE COMMUNITIES
         =================================================================== */}
      <section
        id="commitment"
        aria-labelledby="commitment-heading"
        className="border-t border-frf-forest/10 bg-white py-20 sm:py-24 lg:py-28"
      >
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
          <ScrollReveal>
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-frf-terracotta">
                06 · Our Commitment to Village Communities
              </p>
              <h2
                id="commitment-heading"
                className="mt-3 font-heading text-3xl font-bold leading-tight text-frf-forest sm:text-4xl"
              >
                Trust is built in daylight — never hidden in fine print.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-frf-forest/75">
                Here are the four operating promises that guide every partnership, every batch, and
                every pack that leaves our hub.
              </p>
            </div>
          </ScrollReveal>

          <ScrollReveal delayMs={80} className="mt-10">
            <div className="grid gap-5 sm:grid-cols-2">
              {COMMUNITY_COMMITMENTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-3xl border border-frf-forest/10 bg-frf-ivory/75 p-6 sm:p-8"
                  >
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-frf-terracotta shadow-2xs">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-4 font-heading text-xl font-bold text-frf-forest">
                      {item.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-frf-forest/80">{item.body}</p>
                  </div>
                );
              })}
            </div>
          </ScrollReveal>

          {/* Contextual Interactive Pack Label Explainer */}
          <ScrollReveal delayMs={120} className="mt-10">
            <PackTraceExplainer />
          </ScrollReveal>

          {/* Optional Expandable Secondary Questions (Native Accessible Details) */}
          <ScrollReveal delayMs={140} className="mt-10">
            <div className="rounded-3xl border border-frf-forest/10 bg-frf-ivory/50 p-6 sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-frf-terracotta">
                Further Reading
              </p>
              <h3 className="mt-1 font-heading text-lg font-bold text-frf-forest">
                Honest answers on seasonality, labels &amp; partnerships
              </h3>
              <div className="mt-4 divide-y divide-frf-forest/10">
                {SECONDARY_QA.map((item) => (
                  <details key={item.q} className="group py-3.5 first:pt-0 last:pb-0">
                    <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-frf-forest transition hover:text-frf-terracotta [&::-webkit-details-marker]:hidden">
                      <span>{item.q}</span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-frf-terracotta transition-transform group-open:rotate-180" />
                    </summary>
                    <p className="mt-2.5 pr-6 text-sm leading-relaxed text-frf-forest/75">
                      {item.a}
                    </p>
                  </details>
                ))}
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* ===================================================================
          SECTION 8: CLOSING STORY & CTA
         =================================================================== */}
      <section aria-labelledby="closing-heading" className="bg-frf-ivory px-5 py-16 sm:px-8 sm:py-20 lg:px-10">
        <ScrollReveal>
          <div className="mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-frf-forest px-6 py-14 text-frf-cream shadow-[0_28px_70px_-32px_rgba(21,45,35,0.55)] sm:px-12 sm:py-20 lg:px-16">
            <div className="mx-auto max-w-3xl text-center">
              <Image
                src="/brand/logos/logo-circular-icon.webp"
                alt="First Rain Farms emblem"
                width={56}
                height={56}
                className="mx-auto h-14 w-14"
              />
              <p className="mt-5 font-accent text-lg italic text-frf-ochre sm:text-xl">
                Life Grows Here, Naturally.
              </p>
              <h2
                id="closing-heading"
                className="mt-3 font-heading text-3xl font-bold leading-tight text-white sm:text-4xl lg:text-[42px]"
              >
                When you know the village, every meal feels closer to home.
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-frf-cream/85 sm:text-base">
                Explore small-batch harvests crafted by Indian village families, discover what is
                fresh this season, or trace a pack already resting in your kitchen.
              </p>

              <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
                <Link
                  href="/shop"
                  className="inline-flex min-h-12 items-center gap-2 rounded-full bg-frf-cream px-7 text-sm font-semibold text-frf-forest transition hover:bg-white"
                >
                  Explore Village Harvests
                  <ArrowRight className="h-4 w-4 text-frf-terracotta" />
                </Link>
                <Link
                  href="/seasonal"
                  className="inline-flex min-h-12 items-center gap-2 rounded-full border border-frf-cream/30 bg-white/5 px-6 text-sm font-semibold text-frf-cream transition hover:border-frf-ochre hover:bg-white/10"
                >
                  Seasonal Harvests
                </Link>
                <Link
                  href="/track"
                  className="inline-flex min-h-12 items-center gap-2 rounded-full border border-frf-cream/30 bg-white/5 px-6 text-sm font-semibold text-frf-cream transition hover:border-frf-ochre hover:bg-white/10"
                >
                  <QrCode className="h-4 w-4 text-frf-ochre" />
                  Trace a Pack
                </Link>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </section>
    </article>
  );
}
