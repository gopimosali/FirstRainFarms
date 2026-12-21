'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  Gift,
  Globe,
  Leaf,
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
import { type FormEvent, Suspense, useEffect, useState } from 'react';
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
  const [searchQuery, setSearchQuery] = useState('');

  const { language, setLanguage } = useDeliveryContextStore();
  const openDrawer = useCartDrawerStore((s) => s.openDrawer);
  const totalQuantity = useCartDrawerStore((s) => s.getTotalQuantity());
  const subtotalPaise = useCartDrawerStore((s) => s.getSubtotalPaise());

  const copy = getCopy(language);

  const categoryBarLinks = [
    { href: '/collections/all', label: 'All Products' },
    { href: '/collections/ghee-and-oils', label: copy.nav.gheeOils },
    { href: '/collections/spices-and-masalas', label: copy.nav.spices },
    { href: '/collections/pickles-and-homemade', label: copy.nav.pickles },
    { href: '/collections/grains-and-millets', label: copy.nav.millets },
    { href: '/gifting', label: copy.nav.combosGifting },
    { href: '/global-shipping', label: copy.nav.globalShipping },
    { href: '/our-villages', label: copy.nav.ourStory },
  ];

  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    }
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, []);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    setMobileMenuOpen(false);
    router.push(q ? `/collections/all?search_query=${encodeURIComponent(q)}` : '/collections/all');
  }

  return (
    <header className="sticky top-0 z-40 bg-white shadow-[0_1px_4px_rgba(30,63,50,0.06)]">
      {/* Warm Light Info Strip (Helpful shipping threshold — never dark/loud) */}
      <div className="border-b border-frf-forest/8 bg-frf-cream/80 px-4 py-1.5 text-[11px] text-frf-forest/85">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 sm:px-2 lg:px-4">
          <p className="flex items-center gap-1.5 truncate font-medium">
            <Truck className="h-3.5 w-3.5 shrink-0 text-frf-terracotta" />
            <span>Free India delivery above ₹999 · Fresh small-batch dispatch</span>
          </p>
          <div className="hidden items-center gap-4 text-[11px] font-medium md:flex">
            <Link href="/batch/FRF-GHE-2612A" className="inline-flex items-center gap-1 hover:text-frf-terracotta">
              <QrCode className="h-3 w-3 text-frf-terracotta" />
              Trace a Batch
            </Link>
            <span className="text-frf-forest/25">|</span>
            <Link href="/global-shipping" className="inline-flex items-center gap-1 hover:text-frf-terracotta">
              <Globe className="h-3 w-3 text-frf-terracotta" />
              Ships Worldwide Every Friday
            </Link>
          </div>
        </div>
      </div>

      {/* Main E-Commerce Header Row: Logo + Visible Search Bar + Account + Cart */}
      <div className="border-b border-frf-forest/10">
        <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-3 px-4 sm:h-[68px] sm:px-6 lg:px-8">
          {/* Left: Mobile Menu + Logo */}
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

          {/* Center: Single Global E-Commerce Search Bar synced with ?search_query= (Desktop) */}
          <Suspense
            fallback={
              <div className="hidden h-10 max-w-lg flex-1 rounded-lg border border-frf-forest/12 bg-frf-ivory/60 lg:block" />
            }
          >
            <HeaderDesktopSearch pathname={pathname} />
          </Suspense>

          {/* Right: Language + Account + Live Cart Button */}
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

      {/* Desktop E-Commerce Category Navigation Row (All Aisles Directly Accessible) */}
      <nav
        aria-label="Shop categories"
        className="hidden border-b border-frf-forest/10 bg-white lg:block"
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-8">
          <ul className="flex items-center gap-7">
            {categoryBarLinks.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`relative block py-2.5 text-[13px] transition-colors ${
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
                </li>
              );
            })}
          </ul>
          <Link
            href="/collections/all?is_trial_size=true"
            className="rounded-md bg-frf-terracotta/10 px-2.5 py-1 text-[11px] font-bold text-frf-terracotta transition-colors hover:bg-frf-terracotta hover:text-white"
          >
            Trial Packs from ₹299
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
              <form onSubmit={handleSearchSubmit} className="mb-4">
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

              <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-frf-terracotta">
                Shop Categories
              </p>
              <ul className="mt-2 space-y-1">
                {categoryBarLinks.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex min-h-11 items-center justify-between rounded-lg px-3 text-sm font-medium text-frf-forest hover:bg-frf-ivory"
                    >
                      <span>{item.label}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-frf-forest/35" />
                    </Link>
                  </li>
                ))}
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
                  href="/batch/FRF-GHE-2612A"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/15 text-xs font-semibold text-frf-forest"
                >
                  <QrCode className="h-3.5 w-3.5 text-frf-terracotta" />
                  Trace Batch
                </Link>
                <Link
                  href="/seasonal"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/15 text-xs font-semibold text-frf-forest"
                >
                  <Leaf className="h-3.5 w-3.5 text-frf-terracotta" />
                  Seasonal
                </Link>
                <Link
                  href="/gifting"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-frf-forest/15 text-xs font-semibold text-frf-forest"
                >
                  <Gift className="h-3.5 w-3.5 text-frf-terracotta" />
                  Combos
                </Link>
              </div>

              <div className="mt-4 border-t border-frf-forest/10 pt-4">
                <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-frf-forest/60">
                  <Sprout className="mr-1 inline h-3.5 w-3.5 text-frf-terracotta" />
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
