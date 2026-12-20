import Image from 'next/image';

const COLORS = [
  { name: 'Textured Cream', hex: '#F4EEE1', role: 'Primary Background', cls: 'bg-frf-cream border border-frf-forest/20' },
  { name: 'Deep Forest Green', hex: '#1E3F32', role: 'Primary / Headers / CTAs', cls: 'bg-frf-forest' },
  { name: 'Terracotta Brown', hex: '#A65A38', role: 'Secondary / Harvest Badges', cls: 'bg-frf-terracotta' },
  { name: 'Muted Sage Green', hex: '#6E8473', role: 'Botanical Accents', cls: 'bg-frf-sage' },
  { name: 'Golden Ochre', hex: '#C98A4B', role: 'Warm Highlights', cls: 'bg-frf-ochre' },
];

export default function DesignSystemPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-12 sm:px-6 lg:px-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-frf-terracotta">
          First Rain Farms · docs/BRANDING.md
        </p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-frf-forest sm:text-4xl">
          Brand Design System &amp; Tokens
        </h1>
        <p className="mt-2 font-accent text-base italic text-frf-forest/75">
          Life Grows Here, Naturally.
        </p>
      </div>

      {/* Palette */}
      <section>
        <h2 className="font-heading text-xl font-bold text-frf-forest">Color Palette</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {COLORS.map((c) => (
            <div key={c.hex} className="overflow-hidden rounded-xl border border-frf-forest/15 bg-white/75">
              <div className={`h-24 w-full ${c.cls}`} />
              <div className="p-3">
                <p className="text-sm font-bold text-frf-forest">{c.name}</p>
                <p className="font-mono text-xs text-frf-terracotta">{c.hex}</p>
                <p className="mt-1 text-xs text-frf-forest/70">{c.role}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Typography */}
      <section className="rounded-2xl border border-frf-forest/15 bg-white/65 p-6">
        <h2 className="font-heading text-xl font-bold text-frf-forest">Typography</h2>
        <div className="mt-4 space-y-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-frf-sage">Heading · Libre Baskerville</p>
            <p className="font-heading text-3xl font-bold text-frf-forest">
              A2 Bilona Cultured Cow Ghee — Guntur Village Harvest
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-frf-sage">Accent · Lora</p>
            <p className="font-accent text-xl italic text-frf-terracotta">
              Life Grows Here, Naturally. — FirstRainFarms.com
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-frf-sage">Body &amp; UI · DM Sans</p>
            <p className="text-sm leading-relaxed text-frf-forest/85">
              Hand-churned in earthen pots from free-grazing indigenous cows. Every batch is lab
              tested, packed in reusable glass jars, and dispatched with FEFO freshness guarantees.
            </p>
          </div>
        </div>
      </section>

      {/* Logos */}
      <section>
        <h2 className="font-heading text-xl font-bold text-frf-forest">Optimized Web Logos</h2>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <div className="flex flex-col items-center justify-center rounded-2xl border border-frf-forest/15 bg-frf-cream p-8">
            <Image
              src="/brand/logos/logo-primary-stacked.webp"
              alt="Primary stacked logo"
              width={240}
              height={240}
              className="h-44 w-auto"
            />
            <p className="mt-3 text-xs text-frf-forest/70">logo-primary-stacked.webp</p>
          </div>
          <div className="flex flex-col items-center justify-center gap-6 rounded-2xl bg-frf-forest p-8 text-frf-cream">
            <Image
              src="/brand/logos/logo-horizontal-dark.webp"
              alt="Horizontal dark logo"
              width={320}
              height={80}
              className="h-14 w-auto"
            />
            <Image
              src="/brand/logos/logo-circular-icon.webp"
              alt="Circular icon mark"
              width={96}
              height={96}
              className="h-20 w-20"
            />
            <p className="text-xs text-frf-cream/75">
              logo-horizontal-dark.webp &amp; logo-circular-icon.webp
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
