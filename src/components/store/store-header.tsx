'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronDown,
  Gift,
  Globe,
  Leaf,
  Menu,
  QrCode,
  Search,
  ShoppingBag,
  Sprout,
  User,
  X,
} from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { getCopy, SUPPORTED_LOCALES } from '@/lib/i18n/translations';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';
import { LanguageSelector } from './language-selector';

export function StoreHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [shopMenuOpen, setShopMenuOpen] = useState(false);
  const [mobileShopExpanded, setMobileShopExpanded] = useState(false);
  const [drawerQuery, setDrawerQuery] = useState('');
  const shopMenuRef = useRef<HTMLDivElement>(null);

  const { language, setLanguage } = useDeliveryContextStore();
  const openDrawer = useCartDrawerStore((s) => s.openDrawer);
  const totalQuantity = useCartDrawerStore((s) => s.getTotalQuantity());

  const copy = getCopy(language);

  const primaryNavLinks = [
    { href: '/gifting', label: copy.nav.combosGifting, icon: Gift },
    { href: '/our-villages', label: copy.nav.ourStory, icon: Sprout },
    { href: '/global-shipping', label: copy.nav.globalShipping, icon: Globe },
  ];

  const pantryAisles = [
    {
      href: '/collections/ghee-and-oils',
      label: copy.nav.gheeOils,
      hint: 'Bilona cow ghee & wood-pressed oils',
    },
    {
      href: '/collections/spices-and-masalas',
      label: copy.nav.spices,
      hint: 'Single-origin sun-dried spices',
    },
    {
      href: '/collections/pickles-and-homemade',
      label: copy.nav.pickles,
      hint: 'Sun-cured village recipes',
    },
    {
      href: '/collections/grains-and-millets',
      label: copy.nav.millets,
      hint: 'Rain-fed unpolished grains',
    },
  ];

  const waysToShop = [
    { href: '/seasonal', label: copy.nav.seasonal, badge: 'Fresh' },
    { href: '/collections/all?is_trial_size=true', label: copy.nav.trialPacks, badge: 'From ₹299' },
    {
      href: '/collections/all?shipping_type=intl_export',
      label: copy.nav.exportReady,
      badge: 'US · UK · UAE',
    },
    { href: '/batch/FRF-GHE-2612A', label: copy.nav.tracePack, badge: 'QR' },
  ];

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (shopMenuRef.current && !shopMenuRef.current.contains(event.target as Node)) {
        setShopMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setShopMenuOpen(false);
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  function handleDrawerSearch(e: FormEvent) {
    e.preventDefault();
    const q = drawerQuery.trim();
    setMobileMenuOpen(false);
    router.push(q ? `/collections/all?search_query=${encodeURIComponent(q)}` : '/collections/all');
  }

  const isShopActive =
    pathname.startsWith('/collections') ||
    pathname.startsWith('/products') ||
    pathname === '/seasonal';

  return (
    <header className="sticky top-0 z-40 border-b border-frf-forest/12 bg-white/96 backdrop-blur-md">
      <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-3 px-4 sm:h-[68px] sm:px-6 lg:px-8">
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileMenuOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center text-frf-forest transition-colors hover:bg-frf-cream-light lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link href="/" className="flex items-center">
            <Image
              src="/brand/logos/logo-horizontal-light.webp"
              alt="First Rain Farms"
              width={200}
              height={50}
              priority
              className="h-8 w-auto sm:h-10"
            />
          </Link>
        </div>

        {/* Clean 4-item studio nav */}
        <nav aria-label="Main navigation" className="hidden items-center gap-8 lg:flex">
          <div ref={shopMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={shopMenuOpen}
              aria-haspopup="menu"
              onClick={() => setShopMenuOpen((v) => !v)}
              className={`inline-flex items-center gap-1 whitespace-nowrap py-1 text-[13px] font-medium tracking-wide transition-colors ${
                isShopActive || shopMenuOpen
                  ? 'text-frf-terracotta'
                  : 'text-frf-forest hover:text-frf-terracotta'
              }`}
            >
              <span>{copy.nav.shop}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${shopMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {shopMenuOpen && (
              <div
                role="menu"
                className="absolute -left-6 top-full z-50 mt-4 w-[680px] border border-frf-forest/15 bg-white p-6 shadow-lg"
              >
                <div className="grid grid-cols-12 gap-6">
                  <div className="col-span-5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-frf-forest/50">
                      {copy.nav.pantryAisles}
                    </p>
                    <ul className="mt-3 divide-y divide-frf-forest/8">
                      {pantryAisles.map((aisle) => (
                        <li key={aisle.href}>
                          <Link
                            href={aisle.href}
                            role="menuitem"
                            onClick={() => setShopMenuOpen(false)}
                            className="group block py-2.5 transition-colors"
                          >
                            <div className="flex items-center justify-between text-sm font-medium text-frf-forest group-hover:text-frf-terracotta">
                              <span>{aisle.label}</span>
                              <ArrowRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
                            </div>
                            <p className="mt-0.5 text-[11px] text-frf-forest/55">{aisle.hint}</p>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <Link
                      href="/collections/all"
                      role="menuitem"
                      onClick={() => setShopMenuOpen(false)}
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-frf-forest underline underline-offset-4 hover:text-frf-terracotta"
                    >
                      {copy.nav.shopAll}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="col-span-4 border-l border-frf-forest/10 pl-5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-frf-forest/50">
                      {copy.nav.waysToShop}
                    </p>
                    <ul className="mt-3 space-y-1">
                      {waysToShop.map((way) => (
                        <li key={way.href}>
                          <Link
                            href={way.href}
                            role="menuitem"
                            onClick={() => setShopMenuOpen(false)}
                            className="flex items-center justify-between py-2 text-sm text-frf-forest hover:text-frf-terracotta"
                          >
                            <span>{way.label}</span>
                            {way.badge && (
                              <span className="border border-frf-forest/15 px-1.5 py-0.5 font-mono text-[10px] text-frf-forest/70">
                                {way.badge}
                              </span>
                            )}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="col-span-3 border-l border-frf-forest/10 pl-5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-frf-forest/50">
                      {copy.nav.featuredHarvest}
                    </p>
                    <Link
                      href="/products/a2-bilona-cultured-cow-ghee"
                      role="menuitem"
                      onClick={() => setShopMenuOpen(false)}
                      className="group mt-3 block"
                    >
                      <div className="relative aspect-[3/4] w-full overflow-hidden border border-frf-forest/10 bg-frf-cream-light">
                        <Image
                          src="/brand/products/a2-cow-ghee.webp"
                          alt="A2 Bilona Cow Ghee from Tenali Village"
                          fill
                          sizes="180px"
                          className="object-cover transition-transform duration-500 group-hover:scale-103"
                        />
                      </div>
                      <p className="mt-2 font-heading text-xs font-bold text-frf-forest group-hover:text-frf-terracotta">
                        Tenali A2 Cow Ghee
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-frf-forest/55">
                        FRF-GHE-2612A
                      </p>
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>

          {primaryNavLinks.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap py-1 text-[13px] tracking-wide transition-colors ${
                  active
                    ? 'font-semibold text-frf-terracotta underline underline-offset-8'
                    : 'font-medium text-frf-forest hover:text-frf-terracotta'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right Utility Controls */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href="/collections/all"
            aria-label="Search harvests"
            className="hidden h-10 w-10 items-center justify-center text-frf-forest/80 transition-colors hover:bg-frf-cream-light hover:text-frf-terracotta sm:inline-flex"
          >
            <Search className="h-4 w-4" />
          </Link>

          <Link
            href="/account"
            aria-label="Account"
            className="hidden h-10 w-10 items-center justify-center text-frf-forest/80 transition-colors hover:bg-frf-cream-light hover:text-frf-terracotta sm:inline-flex"
          >
            <User className="h-4 w-4" />
          </Link>

          <div className="sm:hidden">
            <LanguageSelector compact />
          </div>
          <div className="hidden sm:block">
            <LanguageSelector />
          </div>

          <button
            type="button"
            onClick={openDrawer}
            aria-label="Open bag"
            className="inline-flex h-10 items-center gap-2 bg-frf-forest px-3.5 text-xs font-semibold tracking-wide text-white transition-colors hover:bg-frf-terracotta sm:px-4"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="hidden sm:inline">{copy.nav.basket}</span>
            <span className="font-mono text-xs tabular-nums">({totalQuantity})</span>
          </button>
        </div>
      </div>

      {/* Crisp Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-frf-forest/35 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[86vw] max-w-sm flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-frf-forest/12 px-5 py-4">
              <Image
                src="/brand/logos/logo-horizontal-light.webp"
                alt="First Rain Farms"
                width={150}
                height={38}
                className="h-7 w-auto"
              />
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center text-frf-forest hover:bg-frf-cream-light"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-5 py-4">
              <form onSubmit={handleDrawerSearch} className="mb-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-frf-forest/45" />
                  <input
                    type="search"
                    value={drawerQuery}
                    onChange={(e) => setDrawerQuery(e.target.value)}
                    placeholder="Search ghee, turmeric, batch..."
                    className="h-11 w-full border border-frf-forest/20 bg-frf-cream-light/60 pl-9 pr-3 text-sm text-frf-forest placeholder:text-frf-forest/45 focus:border-frf-forest focus:bg-white focus:outline-none"
                  />
                </div>
              </form>

              <div className="border-y border-frf-forest/12">
                <button
                  type="button"
                  onClick={() => setMobileShopExpanded((v) => !v)}
                  className="flex min-h-12 w-full items-center justify-between text-left text-sm font-semibold text-frf-forest"
                >
                  <span>{copy.nav.shop}</span>
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${
                      mobileShopExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {mobileShopExpanded && (
                  <ul className="space-y-1 border-t border-frf-forest/8 py-2">
                    {pantryAisles.map((aisle) => (
                      <li key={aisle.href}>
                        <Link
                          href={aisle.href}
                          onClick={() => setMobileMenuOpen(false)}
                          className="flex min-h-10 items-center justify-between text-sm text-frf-forest/85 hover:text-frf-terracotta"
                        >
                          <span>{aisle.label}</span>
                          <ArrowRight className="h-3.5 w-3.5 text-frf-forest/35" />
                        </Link>
                      </li>
                    ))}
                    <li>
                      <Link
                        href="/collections/all"
                        onClick={() => setMobileMenuOpen(false)}
                        className="flex min-h-10 items-center justify-between text-sm font-semibold text-frf-terracotta"
                      >
                        <span>{copy.nav.shopAll}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </li>
                  </ul>
                )}
              </div>

              <ul className="divide-y divide-frf-forest/10 border-b border-frf-forest/10">
                {primaryNavLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className="flex min-h-12 items-center justify-between text-sm font-medium text-frf-forest hover:text-frf-terracotta"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Icon className="h-4 w-4 text-frf-terracotta" />
                          <span>{item.label}</span>
                        </span>
                        <ArrowRight className="h-4 w-4 text-frf-forest/30" />
                      </Link>
                    </li>
                  );
                })}
                <li>
                  <Link
                    href="/account"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-12 items-center justify-between text-sm font-medium text-frf-forest hover:text-frf-terracotta"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <User className="h-4 w-4 text-frf-terracotta" />
                      <span>Account &amp; Orders</span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-frf-forest/30" />
                  </Link>
                </li>
              </ul>

              <div className="mt-5">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-frf-forest/50">
                  {copy.nav.waysToShop}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Link
                    href="/seasonal"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-9 items-center gap-1.5 border border-frf-forest/20 px-3 text-xs font-medium text-frf-forest"
                  >
                    <Leaf className="h-3.5 w-3.5 text-frf-terracotta" />
                    {copy.nav.seasonal}
                  </Link>
                  <Link
                    href="/batch/FRF-GHE-2612A"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-9 items-center gap-1.5 border border-frf-forest/20 px-3 text-xs font-medium text-frf-forest"
                  >
                    <QrCode className="h-3.5 w-3.5 text-frf-terracotta" />
                    {copy.nav.tracePack}
                  </Link>
                </div>
              </div>

              <div className="mt-5 border-t border-frf-forest/10 pt-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-frf-forest/50">
                  Language / भाषा / భాష
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SUPPORTED_LOCALES.map((loc) => (
                    <button
                      key={loc.code}
                      type="button"
                      onClick={() => setLanguage(loc.code)}
                      className={`min-h-9 border px-3 text-xs font-medium transition-colors ${
                        language === loc.code
                          ? 'border-frf-forest bg-frf-forest text-white'
                          : 'border-frf-forest/20 bg-white text-frf-forest'
                      }`}
                    >
                      {loc.nativeLabel}
                    </button>
                  ))}
                </div>
              </div>
            </nav>
          </aside>
        </div>
      )}
    </header>
  );
}
