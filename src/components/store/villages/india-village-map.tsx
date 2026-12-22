'use client';

import { ArrowRight, Compass, Info, MapPin, ShieldCheck, Sprout } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { type VerifiedVillagePartner } from './types';

interface MapPoint {
  x: number;
  y: number;
}

/**
 * Approximate editorial coordinates on our 440x500 India SVG canvas keyed by 2-digit GST state code
 * or normalized lowercase state name so real verified partners automatically pin onto their state.
 */
const STATE_COORDS: Record<string, MapPoint> = {
  '01': { x: 148, y: 74 }, // Jammu & Kashmir
  '02': { x: 164, y: 112 }, // Himachal Pradesh
  '03': { x: 138, y: 122 }, // Punjab
  '05': { x: 192, y: 136 }, // Uttarakhand
  '06': { x: 148, y: 152 }, // Haryana
  '07': { x: 162, y: 164 }, // Delhi
  '08': { x: 112, y: 196 }, // Rajasthan
  '09': { x: 214, y: 188 }, // Uttar Pradesh
  '10': { x: 274, y: 206 }, // Bihar
  '11': { x: 318, y: 184 }, // Sikkim
  '18': { x: 368, y: 198 }, // Assam
  '19': { x: 308, y: 248 }, // West Bengal
  '20': { x: 274, y: 244 }, // Jharkhand
  '21': { x: 268, y: 292 }, // Odisha
  '22': { x: 226, y: 274 }, // Chhattisgarh
  '23': { x: 174, y: 246 }, // Madhya Pradesh
  '24': { x: 86, y: 254 }, // Gujarat
  '27': { x: 136, y: 312 }, // Maharashtra
  '29': { x: 146, y: 382 }, // Karnataka
  '30': { x: 116, y: 366 }, // Goa
  '32': { x: 148, y: 446 }, // Kerala
  '33': { x: 184, y: 428 }, // Tamil Nadu
  '36': { x: 184, y: 336 }, // Telangana
  '37': { x: 202, y: 368 }, // Andhra Pradesh
};

const STATE_NAME_TO_CODE: Record<string, string> = {
  'andhra pradesh': '37',
  telangana: '36',
  'tamil nadu': '33',
  karnataka: '29',
  kerala: '32',
  maharashtra: '27',
  gujarat: '24',
  rajasthan: '08',
  'madhya pradesh': '23',
  'uttar pradesh': '09',
  odisha: '21',
  'west bengal': '19',
  assam: '18',
  punjab: '03',
  haryana: '06',
  uttarakhand: '05',
  'himachal pradesh': '02',
  bihar: '10',
  jharkhand: '20',
  chhattisgarh: '22',
  goa: '30',
  sikkim: '11',
  delhi: '07',
};

interface IllustrativeRegion {
  id: string;
  regionName: string;
  statesLabel: string;
  x: number;
  y: number;
  climateNote: string;
  craftStory: string;
  traditionalIngredients: string[];
  categoryLinks: { label: string; href: string }[];
}

/**
 * Educational agricultural heritage regions of India — explicitly badged in the UI
 * as illustrative regional food context (never represented as active vendor claims).
 */
const ILLUSTRATIVE_REGIONS: IllustrativeRegion[] = [
  {
    id: 'andhra-deccan',
    regionName: 'Coastal Andhra & Deccan Belt',
    statesLabel: 'Andhra Pradesh & Telangana',
    x: 198,
    y: 356,
    climateNote: 'Black cotton & alluvial river soils with bright summer sun',
    craftStory:
      'Known across generations for sun-cured turmeric, fiery red chillies, homemade summer mango pickles, and aromatic spice podis prepared in village courtyards.',
    traditionalIngredients: ['Turmeric & Red Chillies', 'Raw Mango Pickles', 'Sesame & Groundnut Oil', 'Traditional Podis'],
    categoryLinks: [
      { label: 'Spices, Masalas & Podis', href: '/collections/spices-and-masalas' },
      { label: 'Pickles & Chutneys', href: '/collections/pickles-and-chutneys' },
    ],
  },
  {
    id: 'karnataka-drylands',
    regionName: 'Deccan Drylands & Malnad Hills',
    statesLabel: 'Karnataka',
    x: 146,
    y: 382,
    climateNote: 'Rain-fed red loamy soils & misty Western Ghats slopes',
    craftStory:
      'Dryland farming communities here preserve hardy, low-water millets and groundnuts pressed slowly on wooden mills, while the hilly slopes grow shade-grown coffee and forest honey.',
    traditionalIngredients: ['Unpolished Millets', 'Cold-Pressed Groundnut Oil', 'Shade-Grown Coffee', 'Forest Honey'],
    categoryLinks: [
      { label: 'Millets, Grains & Pulses', href: '/collections/grains-and-millets' },
      { label: 'Cold-Pressed Oils', href: '/collections/cold-pressed-oils' },
    ],
  },
  {
    id: 'tamil-kongu',
    regionName: 'Kongu & Cauvery Delta',
    statesLabel: 'Tamil Nadu',
    x: 184,
    y: 428,
    climateNote: 'Warm tropical sun & river-fed farmland',
    craftStory:
      'Home to deep-rooted food knowledge around drumstick (moringa) leaf harvesting, hand-pounded traditional rice flours, palm jaggery making, and slow-pressed sesame oil.',
    traditionalIngredients: ['Moringa Leaf Powder', 'Palm Jaggery', 'Traditional Rice Flours', 'Cold-Pressed Sesame Oil'],
    categoryLinks: [
      { label: 'Herbal & Leaf Powders', href: '/collections/herbal-and-leaf-powders' },
      { label: 'Natural Sweeteners', href: '/collections/natural-sweeteners' },
    ],
  },
  {
    id: 'western-ghats',
    regionName: 'Western Ghats & Malabar',
    statesLabel: 'Kerala & Coastal Karnataka',
    x: 146,
    y: 444,
    climateNote: 'Monsoon-rich hill terrain & humid coastal groves',
    craftStory:
      'Centuries of spice-garden wisdom thrive under shaded canopies here — where black pepper vines, cardamom, ginger, and coconuts are harvested by small family homesteads.',
    traditionalIngredients: ['Whole Black Pepper', 'Cardamom & Cloves', 'Cold-Pressed Coconut Oil', 'Raw Honey'],
    categoryLinks: [
      { label: 'Spices, Masalas & Podis', href: '/collections/spices-and-masalas' },
      { label: 'Coffee, Tea & Infusions', href: '/collections/coffee-tea-and-infusions' },
    ],
  },
  {
    id: 'central-north',
    regionName: 'Western & Northern Pastoral Plains',
    statesLabel: 'Gujarat, Rajasthan & Northern Plains',
    x: 122,
    y: 222,
    climateNote: 'Dry pastoral grasslands & fertile alluvial plains',
    craftStory:
      'Village dairy households and dry-climate grain farmers across these plains carry forward slow curd-churned ghee making, heirloom wheat & pulse varieties, and aromatic cumin harvests.',
    traditionalIngredients: ['Curd-Churned Cow Ghee', 'Native Pulses & Flours', 'Cumin & Coriander', 'Mustard Oil'],
    categoryLinks: [
      { label: 'Ghee & Traditional Dairy', href: '/collections/ghee-and-dairy' },
      { label: 'Flours & Food Mixes', href: '/collections/flours-and-food-mixes' },
    ],
  },
];

function resolvePartnerCoords(partner: VerifiedVillagePartner, indexOffset: number): MapPoint {
  const byCode = STATE_COORDS[partner.stateCode?.trim()];
  const byName = STATE_COORDS[STATE_NAME_TO_CODE[partner.state.trim().toLowerCase()] ?? ''];
  const base = byCode ?? byName ?? { x: 196, y: 340 };
  // Gently fan multiple verified partners within the same state so pins never overlap
  const angle = indexOffset * 2.1;
  const radius = indexOffset === 0 ? 0 : 12;
  return {
    x: base.x + Math.round(Math.cos(angle) * radius),
    y: base.y + Math.round(Math.sin(angle) * radius),
  };
}

export function IndiaVillageMap({ partners }: { partners: VerifiedVillagePartner[] }) {
  const hasVerifiedPartners = partners.length > 0;
  const [mode, setMode] = useState<'verified' | 'heritage'>(
    hasVerifiedPartners ? 'verified' : 'heritage',
  );
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>(partners[0]?.id ?? '');
  const [selectedRegionId, setSelectedRegionId] = useState<string>(ILLUSTRATIVE_REGIONS[0]!.id);

  const pinnedPartners = useMemo(() => {
    const seenByState = new Map<string, number>();
    return partners.map((partner) => {
      const stateKey = partner.stateCode || partner.state.toLowerCase();
      const idxInState = seenByState.get(stateKey) ?? 0;
      seenByState.set(stateKey, idxInState + 1);
      return {
        partner,
        coords: resolvePartnerCoords(partner, idxInState),
      };
    });
  }, [partners]);

  const activePartner =
    partners.find((p) => p.id === selectedPartnerId) ?? partners[0] ?? null;
  const activeRegion =
    ILLUSTRATIVE_REGIONS.find((r) => r.id === selectedRegionId) ?? ILLUSTRATIVE_REGIONS[0]!;

  return (
    <div className="overflow-hidden rounded-3xl border border-frf-forest/12 bg-white shadow-[0_18px_50px_-28px_rgba(30,63,50,0.2)]">
      {/* Top Mode & Transparency Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-frf-forest/10 bg-frf-cream/55 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-2 text-xs font-semibold text-frf-forest">
          <Compass className="h-4 w-4 text-frf-terracotta" />
          <span>
            {mode === 'verified' && hasVerifiedPartners
              ? `Showing ${partners.length} verified partner ${partners.length === 1 ? 'village' : 'villages'}`
              : 'Illustrative Indian food-craft regions (educational guide)'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasVerifiedPartners && (
            <button
              type="button"
              onClick={() => setMode('verified')}
              aria-pressed={mode === 'verified'}
              className={`min-h-9 rounded-full px-3.5 text-xs font-semibold transition ${
                mode === 'verified'
                  ? 'bg-frf-forest text-white'
                  : 'border border-frf-forest/20 bg-white text-frf-forest hover:border-frf-terracotta'
              }`}
            >
              Verified Partners ({partners.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode('heritage')}
            aria-pressed={mode === 'heritage'}
            className={`min-h-9 rounded-full px-3.5 text-xs font-semibold transition ${
              mode === 'heritage'
                ? 'bg-frf-forest text-white'
                : 'border border-frf-forest/20 bg-white text-frf-forest hover:border-frf-terracotta'
            }`}
          >
            India Craft Regions
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12">
        {/* Left: Interactive Editorial SVG Map of India */}
        <div className="relative flex flex-col items-center justify-center border-b border-frf-forest/10 bg-[#F8F4EA] p-6 sm:p-8 lg:col-span-6 lg:border-r lg:border-b-0">
          <svg
            viewBox="0 0 440 500"
            role="img"
            aria-label="Interactive map of India showing village origins and agricultural craft regions"
            className="h-auto w-full max-w-[380px] select-none"
          >
            <defs>
              <pattern id="frf-map-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                <path
                  d="M 28 0 L 0 0 0 28"
                  fill="none"
                  stroke="#1E3F32"
                  strokeOpacity="0.045"
                  strokeWidth="1"
                />
              </pattern>
            </defs>

            {/* Subtle Cartographic Grid */}
            <rect x="0" y="0" width="440" height="500" rx="20" fill="url(#frf-map-grid)" />

            {/* Stylized Editorial Silhouette of India (Mainland + Islands) */}
            <path
              d="M 150 28
                 L 172 34 L 194 48 L 210 66 L 204 82 L 218 96 L 204 114
                 L 216 130 L 238 148 L 266 164 L 298 176 L 314 166
                 L 328 176 L 348 164 L 376 154 L 398 164 L 414 182
                 L 400 202 L 388 224 L 378 248 L 364 252 L 356 232
                 L 346 216 L 330 218 L 318 238 L 310 264 L 292 276
                 L 278 302 L 254 326 L 228 346 L 212 372 L 206 404
                 L 196 436 L 176 462 L 160 478 L 146 464 L 136 434
                 L 124 398 L 112 362 L 104 326 L 98 292 L 76 286
                 L 56 266 L 54 246 L 76 240 L 62 224 L 82 204
                 L 98 174 L 116 148 L 128 118 L 124 94 L 132 68
                 L 128 46 Z"
              fill="#EFE7D5"
              stroke="#1E3F32"
              strokeOpacity="0.35"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
            {/* Lakshadweep & Andaman/Nicobar Subtle Accents */}
            <circle cx="96" cy="442" r="2.2" fill="#1E3F32" fillOpacity="0.28" />
            <circle cx="102" cy="452" r="1.8" fill="#1E3F32" fillOpacity="0.25" />
            <ellipse cx="356" cy="412" rx="3" ry="10" fill="#1E3F32" fillOpacity="0.24" />
            <ellipse cx="362" cy="442" rx="2.5" ry="7" fill="#1E3F32" fillOpacity="0.22" />

            {/* Subtle Regional Compass Labels */}
            <text
              x="54"
              y="404"
              fill="#1E3F32"
              fillOpacity="0.32"
              fontSize="9"
              letterSpacing="2"
              fontFamily="var(--font-dm-sans), sans-serif"
            >
              ARABIAN SEA
            </text>
            <text
              x="256"
              y="396"
              fill="#1E3F32"
              fillOpacity="0.32"
              fontSize="9"
              letterSpacing="2"
              fontFamily="var(--font-dm-sans), sans-serif"
            >
              BAY OF BENGAL
            </text>

            {/* Interactive Pins: Verified Partners OR Illustrative Craft Regions */}
            {mode === 'verified' && hasVerifiedPartners
              ? pinnedPartners.map(({ partner, coords }) => {
                  const selected = partner.id === activePartner?.id;
                  return (
                    <g
                      key={partner.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Select verified partner ${partner.businessName} in ${partner.village}, ${partner.state}`}
                      onClick={() => setSelectedPartnerId(partner.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedPartnerId(partner.id);
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      {selected && (
                        <circle
                          cx={coords.x}
                          cy={coords.y}
                          r="18"
                          fill="#A65A38"
                          fillOpacity="0.18"
                        />
                      )}
                      <circle
                        cx={coords.x}
                        cy={coords.y}
                        r={selected ? 9 : 7}
                        fill={selected ? '#A65A38' : '#1E3F32'}
                        stroke="#FAF8F3"
                        strokeWidth="2.5"
                      />
                      <text
                        x={coords.x + 13}
                        y={coords.y + 4}
                        fill="#1E3F32"
                        fontSize="11"
                        fontWeight={selected ? '700' : '600'}
                        fontFamily="var(--font-dm-sans), sans-serif"
                      >
                        {partner.village}
                      </text>
                    </g>
                  );
                })
              : ILLUSTRATIVE_REGIONS.map((region) => {
                  const selected = region.id === activeRegion.id;
                  return (
                    <g
                      key={region.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Explore ${region.regionName} (${region.statesLabel})`}
                      onClick={() => setSelectedRegionId(region.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedRegionId(region.id);
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      {selected && (
                        <circle
                          cx={region.x}
                          cy={region.y}
                          r="19"
                          fill="#A65A38"
                          fillOpacity="0.18"
                        />
                      )}
                      <circle
                        cx={region.x}
                        cy={region.y}
                        r={selected ? 9 : 6.5}
                        fill={selected ? '#A65A38' : '#1E3F32'}
                        stroke="#FAF8F3"
                        strokeWidth="2.5"
                      />
                    </g>
                  );
                })}
          </svg>

          {/* Accessible Quick-Select Pills Below Map (Thumb-Friendly on Mobile) */}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {mode === 'verified' && hasVerifiedPartners
              ? partners.map((partner) => {
                  const selected = partner.id === activePartner?.id;
                  return (
                    <button
                      key={partner.id}
                      type="button"
                      onClick={() => setSelectedPartnerId(partner.id)}
                      aria-pressed={selected}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
                        selected
                          ? 'border-frf-terracotta bg-frf-terracotta text-white'
                          : 'border-frf-forest/15 bg-white text-frf-forest hover:border-frf-terracotta'
                      }`}
                    >
                      <MapPin className="h-3 w-3" />
                      {partner.village}, {partner.state}
                    </button>
                  );
                })
              : ILLUSTRATIVE_REGIONS.map((region) => {
                  const selected = region.id === activeRegion.id;
                  return (
                    <button
                      key={region.id}
                      type="button"
                      onClick={() => setSelectedRegionId(region.id)}
                      aria-pressed={selected}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
                        selected
                          ? 'border-frf-terracotta bg-frf-terracotta text-white'
                          : 'border-frf-forest/15 bg-white text-frf-forest hover:border-frf-terracotta'
                      }`}
                    >
                      <MapPin className="h-3 w-3" />
                      {region.statesLabel.split('&')[0]?.trim()}
                    </button>
                  );
                })}
          </div>
        </div>

        {/* Right: Inline Regional / Verified Partner Story & Products */}
        <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-6 lg:p-10">
          {mode === 'verified' && activePartner ? (
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-frf-cream px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-frf-sage">
                <ShieldCheck className="h-3.5 w-3.5" />
                Verified First Rain Partner
              </span>

              <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-frf-terracotta">
                <MapPin className="h-3.5 w-3.5" />
                {activePartner.village} · {activePartner.district}, {activePartner.state}
              </p>

              <h3 className="mt-1.5 font-heading text-2xl font-bold text-frf-forest">
                {activePartner.businessName}
              </h3>

              <p className="mt-3 text-sm leading-relaxed text-frf-forest/80">
                {activePartner.originStory ||
                  'A verified village producer preparing small-batch traditional foods directly for First Rain Farms families.'}
              </p>

              {/* Inline Available Products From This Partner */}
              {activePartner.products.length > 0 && (
                <div className="mt-6 border-t border-frf-forest/10 pt-5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-frf-forest/60">
                    Available From This Partner
                  </p>
                  <div className="mt-3 space-y-2.5">
                    {activePartner.products.slice(0, 3).map((product) => (
                      <Link
                        key={product.id}
                        href={`/products/${product.slug}`}
                        className="group flex items-center justify-between gap-3 rounded-2xl border border-frf-forest/10 bg-frf-ivory/75 p-2.5 transition hover:border-frf-terracotta hover:bg-white"
                      >
                        <div className="flex items-center gap-3">
                          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-frf-cream">
                            {product.imageUrl ? (
                              <Image
                                src={product.imageUrl}
                                alt={product.title}
                                fill
                                sizes="48px"
                                className="object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-frf-terracotta">
                                <Sprout className="h-5 w-5" />
                              </div>
                            )}
                          </div>
                          <div>
                            <p className="text-xs font-bold text-frf-forest group-hover:text-frf-terracotta">
                              {product.title}
                            </p>
                            <p className="text-[11px] text-frf-forest/60">
                              {product.categoryName}
                              {product.minPricePaise
                                ? ` · From ${formatInrFromPaise(product.minPricePaise)}`
                                : ''}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="mr-1 h-4 w-4 shrink-0 text-frf-forest/40 transition-transform group-hover:translate-x-0.5 group-hover:text-frf-terracotta" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-frf-forest/15 bg-frf-cream/80 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-frf-forest/80">
                <Info className="h-3.5 w-3.5 text-frf-terracotta" />
                Illustrative Agricultural Heritage
              </span>

              <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-frf-terracotta">
                <MapPin className="h-3.5 w-3.5" />
                {activeRegion.statesLabel}
              </p>

              <h3 className="mt-1.5 font-heading text-2xl font-bold text-frf-forest">
                {activeRegion.regionName}
              </h3>

              <p className="mt-2 font-accent text-sm italic text-frf-forest/70">
                {activeRegion.climateNote}
              </p>

              <p className="mt-3 text-sm leading-relaxed text-frf-forest/80">
                {activeRegion.craftStory}
              </p>

              <div className="mt-5">
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-frf-forest/60">
                  Regional Food Traditions
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {activeRegion.traditionalIngredients.map((item) => (
                    <span
                      key={item}
                      className="rounded-full border border-frf-forest/12 bg-frf-ivory px-3 py-1 text-xs font-medium text-frf-forest"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-6 border-t border-frf-forest/10 pt-5">
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-frf-forest/60">
                  Explore Related Categories
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2.5">
                  {activeRegion.categoryLinks.map((cat) => (
                    <Link
                      key={cat.href}
                      href={cat.href}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-frf-forest/15 bg-white px-4 text-xs font-semibold text-frf-forest transition hover:border-frf-terracotta hover:text-frf-terracotta"
                    >
                      {cat.label}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Honest Attribution Footnote */}
          <p className="mt-6 border-t border-frf-forest/10 pt-4 text-[11px] leading-relaxed text-frf-forest/60">
            {hasVerifiedPartners
              ? 'Verified partner pins reflect live active producers onboarded with First Rain Farms. Regional heritage notes are educational context on India’s diverse food traditions.'
              : 'We are carefully onboarding our first village partners in person. Regional notes above are educational guides to Indian food heritage — verified partner pins appear here automatically as each farm goes live.'}
          </p>
        </div>
      </div>
    </div>
  );
}
