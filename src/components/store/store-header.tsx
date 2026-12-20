'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronDown,
  Gift,
  Globe,
  Leaf,
  MapPin,
  Menu,
  QrCode,
  Search,
  ShoppingBag,
  Sparkles,
  Sprout,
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

  const { destination_country_code, delivery_pincode, language, setDeliveryLocation, setLanguage } =
    useDeliveryContextStore();
  const openDrawer = useCartDrawerStore((s) => s.openDrawer);
  const totalQuantity = useCartDrawerStore((s) => s.getTotalQuantity());

  const copy = getCopy(language);
  const isExport = destination_country_code !== 'IN';

  // Primary storefront pillars — purposeful D2C brand navigation (zero individual product clutter)
  const primaryNavLinks = [
    { href: '/seasonal', label: copy.nav.seasonal, icon: Leaf },
    { href: '/gifting', label: copy.nav.combosGifting, icon: Gift },
    { href: '/global-shipping', label: copy.nav.globalShipping, icon: Globe },
    { href: '/batch/FRF-GHE-2612A', label: copy.nav.tracePack, icon: QrCode },
    { href: '/our-villages', label: copy.nav.ourVillages, icon: Sprout },
  ];

  // Broad pantry aisles inside the Shop Mega-Menu & mobile accordion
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

  // Customer-intent shortcuts using strict snake_case URL query params
  const waysToShop = [
    {
      href: '/collections/all?is_trial_size=true',
      label: copy.nav.trialPacks,
      badge: 'From ₹299',
    },
    {
      href: '/collections/all?sort_by=newest',
      label: copy.nav.freshThisMonth,
      badge: 'New Batch',
    },
    {
      href: '/collections/all?shipping_type=intl_export',
      label: copy.nav.exportReady,
      badge: 'US · UK · UAE',
    },
    {
      href: '/collections/all?sort_by=featured',
      label: copy.nav.bestsellers,
      badge: null,
    },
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

  const isShopActive = pathname.startsWith('/collections') || pathname.startsWith('/products');

  return (
    <header className="sticky top-0 z-40 border-b border-frf-forest/12 bg-frf-cream/94 backdrop-blur-md">
      {/* Slim Heritage Announcement Bar */}
      <div className="bg-frf-forest px-3 py-1.5 text-center text-[11px] font-medium tracking-wide text-frf-cream sm:text-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-center gap-2">
          <Sparkles className="hidden h-3 w-3 text-frf-ochre sm:inline" />
          {isExport ? (
            <span>
              <strong className="text-frf-ochre">
                {copy.announcementExportPrefix} ({destination_country_code})
              </strong>{' '}
              {copy.announcementExportSuffix}
            </span>
          ) : (
            <span>{copy.announcementDomestic}</span>
          )}
        </div>
      </div>

      {/* Compact Mobile-First Nav (56px mobile, 68px desktop) */}
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-[68px] sm:px-6 lg:px-8">
        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileMenuOpen(true)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-frf-forest transition-colors hover:bg-frf-forest/8 lg:hidden"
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
              className="h-8 w-auto sm:h-10 xl:h-11"
            />
          </Link>
        </div>

        {/* Desktop Nav: 6 Purposeful Brand Pillars + Editorial Shop Mega-Menu */}
        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-4 lg:flex xl:gap-6"
        >
          {/* Shop Mega-Menu Trigger */}
          <div ref={shopMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={shopMenuOpen}
              aria-haspopup="menu"
              onClick={() => setShopMenuOpen((v) => !v)}
              className={`relative inline-flex items-center gap-1 whitespace-nowrap py-1 text-[13px] font-semibold transition-colors xl:text-sm ${
                isShopActive || shopMenuOpen
                  ? 'text-frf-terracotta'
                  : 'text-frf-forest/85 hover:text-frf-terracotta'
              }`}
            >
              <span>{copy.nav.shop}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${shopMenuOpen ? 'rotate-180' : ''}`}
              />
              {isShopActive && (
                <span className="absolute inset-x-0 -bottom-1 h-0.5 rounded-full bg-frf-terracotta" />
              )}
            </button>

            {shopMenuOpen && (
              <div
                role="menu"
                className="absolute -left-8 top-full z-50 mt-3.5 w-[720px] rounded-3xl border border-frf-forest/15 bg-frf-cream-light p-6 shadow-2xl"
              >
                <div className="grid grid-cols-12 gap-6">
                  {/* Column 1: Pantry Aisles */}
                  <div className="col-span-5">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-frf-terracotta">
                      {copy.nav.pantryAisles}
                    </p>
                    <ul className="mt-3 space-y-1">
                      {pantryAisles.map((aisle) => (
                        <li key={aisle.href}>
                          <Link
                            href={aisle.href}
                            role="menuitem"
                            onClick={() => setShopMenuOpen(false)}
                            className="group block rounded-2xl px-3 py-2.5 transition-colors hover:bg-frf-cream"
                          >
                            <div className="flex items-center justify-between text-sm font-semibold text-frf-forest group-hover:text-frf-terracotta">
                              <span>{aisle.label}</span>
                              <ArrowRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
                            </div>
                            <p className="mt-0.5 text-[11px] text-frf-forest/65">{aisle.hint}</p>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <Link
                      href="/collections/all"
                      role="menuitem"
                      onClick={() => setShopMenuOpen(false)}
                      className="mt-3 inline-flex items-center gap-1.5 px-3 text-xs font-bold text-frf-forest underline underline-offset-4 hover:text-frf-terracotta"
                    >
                      {copy.nav.shopAll}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  {/* Column 2: Ways to Shop */}
                  <div className="col-span-4 border-l border-frf-forest/10 pl-5">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-frf-terracotta">
                      {copy.nav.waysToShop}
                    </p>
                    <ul className="mt-3 space-y-1.5">
                      {waysToShop.map((way) => (
                        <li key={way.href}>
                          <Link
                            href={way.href}
                            role="menuitem"
                            onClick={() => setShopMenuOpen(false)}
                            className="flex items-center justify-between rounded-xl px-2.5 py-2 text-sm font-medium text-frf-forest transition-colors hover:bg-frf-cream hover:text-frf-terracotta"
                          >
                            <span>{way.label}</span>
                            {way.badge && (
                              <span className="rounded-full bg-frf-forest/8 px-2 py-0.5 text-[10px] font-semibold text-frf-terracotta">
                                {way.badge}
                              </span>
                            )}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Column 3: Visual Fresh Batch Spotlight */}
                  <div className="col-span-3">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-frf-terracotta">
                      {copy.nav.featuredHarvest}
                    </p>
                    <Link
                      href="/products/a2-bilona-cow-ghee"
                      role="menuitem"
                      onClick={() => setShopMenuOpen(false)}
                      className="group mt-3 block overflow-hidden rounded-2xl border border-frf-forest/15 bg-frf-cream transition-shadow hover:shadow-md"
                    >
                      <div className="relative aspect-[3/4] w-full overflow-hidden">
                        <Image
                          src="/brand/products/a2-cow-ghee.webp"
                          alt="A2 Bilona Cow Ghee from Tenali Village"
                          fill
                          sizes="180px"
                          className="object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      </div>
                      <div className="p-2.5">
                        <p className="font-heading text-xs font-bold text-frf-forest">
                          Tenali A2 Cow Ghee
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-frf-terracotta">
                          QR · FRF-GHE-2612A
                        </p>
                      </div>
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>

          {primaryNavLinks.map((item) => {
            const active =
              pathname === item.href ||
              (item.href.startsWith('/batch') && pathname.startsWith('/batch'));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative whitespace-nowrap py-1 text-[13px] font-medium transition-colors xl:text-sm ${
                  active
                    ? 'font-semibold text-frf-terracotta'
                    : 'text-frf-forest/85 hover:text-frf-terracotta'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-1 h-0.5 rounded-full bg-frf-terracotta" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right Utility Actions: Search + Language + Region + Cart */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href="/collections/all"
            aria-label="Search harvests"
            className="hidden h-10 w-10 items-center justify-center rounded-full text-frf-forest/80 transition-colors hover:bg-frf-forest/8 hover:text-frf-terracotta sm:inline-flex"
          >
            <Search className="h-4.5 w-4.5" />
          </Link>

          <div className="sm:hidden">
            <LanguageSelector compact />
          </div>
          <div className="hidden sm:block">
            <LanguageSelector />
          </div>

          <button
            type="button"
            onClick={() =>
              setDeliveryLocation({
                destination_country_code: isExport ? 'IN' : 'US',
                delivery_pincode: isExport ? '500081' : null,
              })
            }
            title="Switch between India Domestic & Weekly International Export"
            className="inline-flex h-10 items-center gap-1 rounded-full border border-frf-forest/20 bg-frf-cream-light px-2.5 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta sm:px-3"
          >
            {isExport ? (
              <>
                <Globe className="h-3.5 w-3.5 text-frf-terracotta" />
                <span>{destination_country_code}</span>
              </>
            ) : (
              <>
                <MapPin className="h-3.5 w-3.5 text-frf-terracotta" />
                <span>IN{delivery_pincode ? ` · ${delivery_pincode}` : ''}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={openDrawer}
            aria-label="Open cart"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-frf-forest px-3 text-xs font-semibold text-frf-cream shadow-sm transition-colors hover:bg-frf-terracotta sm:px-3.5"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="hidden sm:inline">{copy.nav.basket}</span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-frf-ochre px-1 text-[11px] font-bold tabular-nums text-frf-forest">
              {totalQuantity}
            </span>
          </button>
        </div>
      </div>

      {/* Full-Height Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-frf-forest/50 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[86vw] max-w-sm flex-col bg-frf-cream shadow-2xl">
            <div className="flex items-center justify-between border-b border-frf-forest/15 px-5 py-4">
              <Image
                src="/brand/logos/logo-horizontal-light.webp"
                alt="First Rain Farms"
                width={160}
                height={40}
                className="h-8 w-auto"
              />
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-frf-forest hover:bg-frf-forest/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-4 py-4">
              {/* Quick Search inside Mobile Drawer */}
              <form onSubmit={handleDrawerSearch} className="mb-4 px-1">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-frf-forest/50" />
                  <input
                    type="search"
                    value={drawerQuery}
                    onChange={(e) => setDrawerQuery(e.target.value)}
                    placeholder="Search ghee, village, batch..."
                    className="h-11 w-full rounded-full border border-frf-forest/20 bg-white pl-10 pr-4 text-sm text-frf-forest placeholder:text-frf-forest/45 focus:border-frf-terracotta focus:outline-none"
                  />
                </div>
              </form>

              {/* Expandable Shop Pantry Accordion */}
              <div className="rounded-2xl border border-frf-forest/12 bg-white/65">
                <button
                  type="button"
                  onClick={() => setMobileShopExpanded((v) => !v)}
                  className="flex min-h-12 w-full items-center justify-between px-4 text-left text-base font-semibold text-frf-forest"
                >
                  <span>{copy.nav.shop}</span>
                  <ChevronDown
                    className={`h-4 w-4 text-frf-terracotta transition-transform ${
                      mobileShopExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {mobileShopExpanded && (
                  <div className="border-t border-frf-forest/10 px-3 pb-3 pt-2">
                    <ul className="space-y-0.5">
                      {pantryAisles.map((aisle) => (
                        <li key={aisle.href}>
                          <Link
                            href={aisle.href}
                            onClick={() => setMobileMenuOpen(false)}
                            className="flex min-h-10 items-center justify-between rounded-xl px-2.5 text-sm font-medium text-frf-forest/90 hover:bg-frf-cream"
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
                          className="flex min-h-10 items-center justify-between rounded-xl px-2.5 text-sm font-bold text-frf-terracotta hover:bg-frf-cream"
                        >
                          <span>{copy.nav.shopAll}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </li>
                    </ul>
                  </div>
                )}
              </div>

              {/* Main 5 Brand Pillars */}
              <ul className="mt-3 space-y-1">
                {primaryNavLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className="flex min-h-12 items-center justify-between rounded-xl px-3 text-base font-medium text-frf-forest transition-colors hover:bg-frf-forest/8"
                      >
                        <span className="inline-flex items-center gap-3">
                          <Icon className="h-4.5 w-4.5 text-frf-terracotta" />
                          <span>{item.label}</span>
                        </span>
                        <ArrowRight className="h-4 w-4 text-frf-forest/35" />
                      </Link>
                    </li>
                  );
                })}
              </ul>

              {/* Ways to Shop Quick Pills */}
              <div className="mt-5 border-t border-frf-forest/12 pt-4">
                <p className="px-2 text-[11px] font-semibold uppercase tracking-widest text-frf-terracotta">
                  {copy.nav.waysToShop}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2 px-1">
                  {waysToShop.slice(0, 3).map((way) => (
                    <Link
                      key={way.href}
                      href={way.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="inline-flex min-h-9 items-center rounded-full border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest"
                    >
                      {way.label}
                    </Link>
                  ))}
                </div>
              </div>

              {/* Mobile Language Picker Chips */}
              <div className="mt-5 border-t border-frf-forest/12 pt-4 px-1">
                <p className="px-1 text-[11px] font-semibold uppercase tracking-widest text-frf-terracotta">
                  Language / भाषा / భాష
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SUPPORTED_LOCALES.map((loc) => (
                    <button
                      key={loc.code}
                      type="button"
                      onClick={() => setLanguage(loc.code)}
                      className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition-colors ${
                        language === loc.code
                          ? 'border-frf-forest bg-frf-forest text-frf-cream'
                          : 'border-frf-forest/20 bg-white/75 text-frf-forest'
                      }`}
                    >
                      {loc.nativeLabel}
                    </button>
                  ))}
                </div>
              </div>
            </nav>

            <div className="border-t border-frf-forest/15 px-5 py-3.5 text-xs text-frf-forest/70">
              <div className="flex items-center justify-between">
                <p className="font-accent italic text-frf-terracotta">Life Grows Here, Naturally.</p>
                <Link
                  href="/policies/shipping"
                  onClick={() => setMobileMenuOpen(false)}
                  className="font-semibold text-frf-forest underline underline-offset-2"
                >
                  Policies
                </Link>
              </div>
            </div>
          </aside>
        </div>
      )}
    </header>
  );
}
