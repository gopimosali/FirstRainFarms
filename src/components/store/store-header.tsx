'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronDown,
  Globe,
  Leaf,
  Mail,
  Menu,
  QrCode,
  Search,
  ShoppingBag,
  Sprout,
  Truck,
  User,
  X,
} from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useEffect, useRef, useState } from 'react';
import { getCopy, SUPPORTED_LOCALES } from '@/lib/i18n/translations';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';
import { LanguageSelector } from './language-selector';

function HeaderDesktopSearchInput({
  initialQuery,
  onSearch,
}: {
  initialQuery: string;
  onSearch: (nextValue: string) => void;
}) {
  const [query, setQuery] = useState(initialQuery);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSearch(query);
  }

  return (
    <form onSubmit={handleSubmit} className="hidden max-w-lg flex-1 lg:block">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-frf-forest/45" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search A2 cow ghee, groundnut oil, turmeric, pickles, millets..."
          aria-label="Search products"
          className="h-10 w-full rounded-lg border border-frf-forest/18 bg-frf-ivory/80 pl-10 pr-24 text-xs text-frf-forest placeholder:text-frf-forest/45 transition-colors focus:border-frf-forest focus:bg-white focus:outline-none"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              onSearch('');
            }}
            className="absolute right-[68px] top-1/2 -translate-y-1/2 rounded p-1 text-frf-forest/45 hover:text-frf-terracotta"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="submit"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-frf-cream px-2.5 py-1 text-[11px] font-semibold text-frf-forest transition-colors hover:bg-frf-forest hover:text-white"
        >
          Search
        </button>
      </div>
    </form>
  );
}

function HeaderDesktopSearch({ pathname }: { pathname: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get('search_query') ?? '';

  function navigateWithQuery(nextValue: string) {
    const trimmed = nextValue.trim();
    const basePath = pathname.startsWith('/collections/') ? pathname : '/collections/all';
    const nextParams = new URLSearchParams(
      pathname.startsWith('/collections/') ? searchParams.toString() : '',
    );
    if (trimmed) {
      nextParams.set('search_query', trimmed);
    } else {
      nextParams.delete('search_query');
    }
    const qs = nextParams.toString();
    router.push(qs ? `${basePath}?${qs}` : basePath);
  }

  return (
    <HeaderDesktopSearchInput
      key={urlQuery}
      initialQuery={urlQuery}
      onSearch={navigateWithQuery}
    />
  );
}

export function StoreHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const shopMenuRef = useRef<HTMLDivElement>(null);

  const { language, setLanguage } = useDeliveryContextStore();
  const openDrawer = useCartDrawerStore((s) => s.openDrawer);
  const totalQuantity = useCartDrawerStore((s) => s.getTotalQuantity());
  const subtotalPaise = useCartDrawerStore((s) => s.getSubtotalPaise());

  const copy = getCopy(language);

  // Clean, non-repetitive primary nav: Shop Farm ▾ | Seasonal Harvests | Track Order | Contact Us
  const primaryNavLinks = [
    { href: '/seasonal', label: 'Seasonal Harvests', icon: Leaf },
    { href: '/track', label: 'Track Order', icon: Truck },
    { href: '/contact', label: 'Contact Us', icon: Mail },
  ];

  // Quick category shortcuts tucked neatly inside "Shop Farm ▾"
  const farmAisles = [
    { href: '/collections/all', label: 'All Farm Harvests', hint: 'Browse & filter everything' },
    { href: '/collections/ghee-and-oils', label: copy.nav.gheeOils, hint: 'Bilona ghee & wood-pressed oils' },
    { href: '/collections/spices-and-masalas', label: copy.nav.spices, hint: 'Sun-dried heirloom spices' },
    { href: '/collections/pickles-and-homemade', label: copy.nav.pickles, hint: 'Traditional village recipes' },
    { href: '/collections/grains-and-millets', label: copy.nav.millets, hint: 'Unpolished rain-fed millets' },
    { href: '/gifting', label: copy.nav.combosGifting, hint: 'Starter boxes & gift hampers' },
  ];

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (shopMenuRef.current && !shopMenuRef.current.contains(event.target as Node)) {
        setShopOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        setShopOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  function handleMobileSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    setMobileMenuOpen(false);
    router.push(q ? `/collections/all?search_query=${encodeURIComponent(q)}` : '/collections/all');
  }

  const isShopActive =
    pathname.startsWith('/collections') ||
    pathname.startsWith('/products') ||
    pathname === '/gifting';

  return (
    <header className="sticky top-0 z-40 bg-white shadow-[0_1px_4px_rgba(30,63,50,0.06)]">
      {/* Warm Light Info Strip */}
      <div className="border-b border-frf-forest/8 bg-frf-cream/80 px-4 py-1.5 text-[11px] text-frf-forest/85">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 sm:px-2 lg:px-4">
          <p className="flex items-center gap-1.5 truncate font-medium">
            <Truck className="h-3.5 w-3.5 shrink-0 text-frf-terracotta" />
            <span>Free India delivery above ₹999 · Fresh small-batch dispatch</span>
          </p>
          <div className="hidden items-center gap-4 text-[11px] font-medium md:flex">
            <Link href="/our-villages" className="inline-flex items-center gap-1 hover:text-frf-terracotta">
              <Sprout className="h-3 w-3 text-frf-terracotta" />
              Our Villages
            </Link>
            <span className="text-frf-forest/25">|</span>
            <Link href="/global-shipping" className="inline-flex items-center gap-1 hover:text-frf-terracotta">
              <Globe className="h-3 w-3 text-frf-terracotta" />
              Ships Worldwide Every Friday
            </Link>
          </div>
        </div>
      </div>

      {/* Main E-Commerce Header Row: Logo + Single Synced Search Bar + Account + Cart */}
      <div className="border-b border-frf-forest/10">
        <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-3 px-4 sm:h-[68px] sm:px-6 lg:px-8">
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-frf-forest hover:bg-frf-cream/70 lg:hidden"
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

          <Suspense
            fallback={
              <div className="hidden h-10 max-w-lg flex-1 rounded-lg border border-frf-forest/12 bg-frf-ivory/60 lg:block" />
            }
          >
            <HeaderDesktopSearch pathname={pathname} />
          </Suspense>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <div className="sm:hidden">
              <LanguageSelector compact />
            </div>
            <div className="hidden sm:block">
              <LanguageSelector />
            </div>

            <Link
              href="/account"
              className="hidden h-10 items-center gap-1.5 rounded-lg border border-frf-forest/15 px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-forest hover:bg-frf-ivory sm:inline-flex"
            >
              <User className="h-4 w-4 text-frf-terracotta" />
              <span>Account</span>
            </Link>

            <button
              type="button"
              onClick={openDrawer}
              aria-label="Open shopping cart"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-frf-forest px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-frf-terracotta sm:px-4"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">
                {subtotalPaise > 0 ? formatInrFromPaise(subtotalPaise) : copy.nav.basket}
              </span>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-frf-ochre px-1.5 text-[11px] font-bold tabular-nums text-frf-forest-deep">
                {totalQuantity}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Clean, Uncluttered 4-Item Primary Nav Row (Desktop) */}
      <nav
        aria-label="Main navigation"
        className="hidden border-b border-frf-forest/10 bg-white lg:block"
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-8">
          <div className="flex items-center gap-8">
            {/* 1. Shop Farm ▾ */}
            <div ref={shopMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={shopOpen}
                aria-haspopup="menu"
                onClick={() => setShopOpen((v) => !v)}
                className={`relative inline-flex items-center gap-1.5 py-2.5 text-[13px] transition-colors ${
                  isShopActive || shopOpen
                    ? 'font-bold text-frf-terracotta'
                    : 'font-semibold text-frf-forest hover:text-frf-terracotta'
                }`}
              >
                <span>Shop Farm</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${shopOpen ? 'rotate-180' : ''}`}
                />
                {isShopActive && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-frf-terracotta" />
                )}
              </button>

              {shopOpen && (
                <div
                  role="menu"
                  className="absolute left-0 top-full z-50 mt-1 w-80 rounded-xl border border-frf-forest/12 bg-white p-2 shadow-xl"
                >
                  {farmAisles.map((aisle) => (
                    <Link
                      key={aisle.href}
                      href={aisle.href}
                      role="menuitem"
                      onClick={() => setShopOpen(false)}
                      className="group flex items-center justify-between rounded-lg px-3 py-2.5 transition-colors hover:bg-frf-ivory"
                    >
                      <div>
                        <p className="text-xs font-bold text-frf-forest group-hover:text-frf-terracotta">
                          {aisle.label}
                        </p>
                        <p className="text-[11px] text-frf-forest/60">{aisle.hint}</p>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-frf-forest/35 group-hover:text-frf-terracotta" />
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Seasonal Harvests · 3. Track Order · 4. Contact Us */}
            {primaryNavLinks.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative py-2.5 text-[13px] transition-colors ${
                    active
                      ? 'font-bold text-frf-terracotta'
                      : 'font-medium text-frf-forest/85 hover:text-frf-terracotta'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-frf-terracotta" />
                  )}
                </Link>
              );
            })}
          </div>

          <Link
            href="/track"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-frf-forest/70 hover:text-frf-terracotta"
          >
            <QrCode className="h-3.5 w-3.5 text-frf-terracotta" />
            Verify Batch QR
          </Link>
        </div>
      </nav>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-frf-forest/40 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[86vw] max-w-sm flex-col bg-white shadow-2xl">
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
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-frf-forest hover:bg-frf-cream"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-4 py-4">
              <form onSubmit={handleMobileSearchSubmit} className="mb-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-frf-forest/45" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search ghee, oils, spices..."
                    className="h-11 w-full rounded-lg border border-frf-forest/20 bg-frf-ivory pl-10 pr-4 text-sm text-frf-forest focus:border-frf-forest focus:bg-white focus:outline-none"
                  />
                </div>
              </form>

              <ul className="space-y-1">
                <li>
                  <Link
                    href="/collections/all"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-11 items-center justify-between rounded-lg bg-frf-ivory px-3 text-sm font-bold text-frf-forest"
                  >
                    <span>Shop Farm</span>
                    <ArrowRight className="h-4 w-4 text-frf-terracotta" />
                  </Link>
                </li>
                {primaryNavLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className="flex min-h-11 items-center justify-between rounded-lg px-3 text-sm font-medium text-frf-forest hover:bg-frf-ivory"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Icon className="h-4 w-4 text-frf-terracotta" />
                          <span>{item.label}</span>
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-frf-forest/35" />
                      </Link>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-frf-forest/10 pt-4">
                <Link
                  href="/account"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/15 text-xs font-semibold text-frf-forest"
                >
                  <User className="h-3.5 w-3.5 text-frf-terracotta" />
                  Account
                </Link>
                <Link
                  href="/global-shipping"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/15 text-xs font-semibold text-frf-forest"
                >
                  <Globe className="h-3.5 w-3.5 text-frf-terracotta" />
                  Global Shipping
                </Link>
                <Link
                  href="/our-villages"
                  onClick={() => setMobileMenuOpen(false)}
                  className="col-span-2 flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/15 text-xs font-semibold text-frf-forest"
                >
                  <Sprout className="h-3.5 w-3.5 text-frf-terracotta" />
                  Our Villages &amp; Farmers
                </Link>
              </div>

              <div className="mt-4 border-t border-frf-forest/10 pt-4">
                <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-frf-forest/60">
                  Language / भाषा / భాష
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SUPPORTED_LOCALES.map((loc) => (
                    <button
                      key={loc.code}
                      type="button"
                      onClick={() => setLanguage(loc.code)}
                      className={`min-h-9 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                        language === loc.code
                          ? 'border-frf-forest bg-frf-forest text-white'
                          : 'border-frf-forest/15 bg-frf-ivory text-frf-forest'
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
