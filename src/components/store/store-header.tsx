'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  Globe,
  Leaf,
  Mail,
  Menu,
  Search,
  ShoppingBag,
  Sprout,
  Store,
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

function HeaderSearchInput({
  initialQuery,
  onSearch,
  compact = false,
  autoFocus = false,
}: {
  initialQuery: string;
  onSearch: (nextValue: string) => void;
  compact?: boolean;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState(initialQuery);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSearch(query);
  }

  return (
    <form onSubmit={handleSubmit} className={compact ? 'w-full' : 'hidden max-w-lg flex-1 lg:block'}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-frf-forest/45" />
        <input
          type="search"
          autoFocus={autoFocus}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search A2 cow ghee, groundnut oil, turmeric, pickles, millets..."
          aria-label="Search products"
          className="h-10 w-full rounded-lg border border-frf-forest/18 bg-frf-ivory/80 pl-10 pr-24 text-xs text-frf-forest placeholder:text-frf-forest/45 transition-colors focus:border-frf-forest focus:bg-white focus:outline-none sm:text-xs"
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

function SyncedHeaderSearch({
  pathname,
  compact = false,
  autoFocus = false,
  onSubmitted,
}: {
  pathname: string;
  compact?: boolean;
  autoFocus?: boolean;
  onSubmitted?: () => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get('search_query') ?? '';

  function navigateWithQuery(nextValue: string) {
    const trimmed = nextValue.trim();
    const isCatalogPath = pathname === '/shop' || pathname.startsWith('/collections/');
    const basePath = isCatalogPath ? pathname : '/shop';
    const nextParams = new URLSearchParams(isCatalogPath ? searchParams.toString() : '');
    if (trimmed) {
      nextParams.set('search_query', trimmed);
    } else {
      nextParams.delete('search_query');
    }
    const qs = nextParams.toString();
    router.push(qs ? `${basePath}?${qs}` : basePath);
    onSubmitted?.();
  }

  return (
    <HeaderSearchInput
      key={`${pathname}:${urlQuery}`}
      initialQuery={urlQuery}
      onSearch={navigateWithQuery}
      compact={compact}
      autoFocus={autoFocus}
    />
  );
}

export function StoreHeader() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const { language, setLanguage } = useDeliveryContextStore();
  const openDrawer = useCartDrawerStore((s) => s.openDrawer);
  const totalQuantity = useCartDrawerStore((s) => s.getTotalQuantity());
  const subtotalPaise = useCartDrawerStore((s) => s.getSubtotalPaise());

  const copy = getCopy(language);

  // Clean 2-Zone Primary Navigation (Zero dropdowns, zero duplicate category links)
  const discoveryLinks = [
    { href: '/shop', label: 'Shop', icon: Store },
    { href: '/seasonal', label: 'Seasonal', icon: Leaf },
    { href: '/global-shipping', label: 'Global Shipping', icon: Globe },
    { href: '/our-villages', label: 'Our Villages', icon: Sprout },
  ];

  const supportLinks = [
    { href: '/track', label: 'Track Order', icon: Truck },
    { href: '/contact', label: 'Contact', icon: Mail },
  ];

  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        setMobileSearchOpen(false);
      }
    }
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, []);

  function isLinkActive(href: string) {
    if (href === '/shop') {
      return pathname === '/shop' || pathname.startsWith('/collections') || pathname.startsWith('/products');
    }
    if (href === '/track') {
      return pathname === '/track' || pathname.startsWith('/batch');
    }
    return pathname === href;
  }

  return (
    <header className="sticky top-0 z-40 bg-white shadow-[0_1px_4px_rgba(30,63,50,0.06)]">
      {/* Slim Non-Navigational Status Line */}
      <div className="border-b border-frf-forest/8 bg-frf-cream/80 px-4 py-1.5 text-center text-[11px] font-medium text-frf-forest/85">
        Free India delivery above ₹999 · QR-traced fresh batches · Worldwide dispatch every Friday
      </div>

      {/* Main Row: Logo + Single Synced Search Bar + Mobile 1-Tap Search + Account + Cart */}
      <div className="border-b border-frf-forest/10">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-[66px] sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex shrink-0 items-center gap-1.5">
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
            <SyncedHeaderSearch pathname={pathname} />
          </Suspense>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {/* Mobile 1-Tap Search Toggle */}
            <button
              type="button"
              aria-label="Toggle product search"
              aria-expanded={mobileSearchOpen}
              onClick={() => setMobileSearchOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-frf-forest hover:bg-frf-ivory lg:hidden"
            >
              {mobileSearchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
            </button>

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
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-frf-forest px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-frf-terracotta sm:gap-2 sm:px-4"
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

        {/* Mobile Expandable Instant Search Bar */}
        {mobileSearchOpen && (
          <div className="border-t border-frf-forest/10 bg-white px-4 py-2.5 lg:hidden">
            <Suspense fallback={<div className="h-10 rounded-lg bg-frf-ivory" />}>
              <SyncedHeaderSearch
                pathname={pathname}
                compact
                autoFocus
                onSubmitted={() => setMobileSearchOpen(false)}
              />
            </Suspense>
          </div>
        )}
      </div>

      {/* Desktop 2-Zone Primary Nav: Discovery (Left) + Order Support (Right) */}
      <nav
        aria-label="Main navigation"
        className="hidden border-b border-frf-forest/10 bg-white lg:block"
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-8">
          <ul className="flex items-center gap-8">
            {discoveryLinks.map((item) => {
              const active = isLinkActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`relative block py-2.5 text-[13px] transition-colors ${
                      active
                        ? 'font-bold text-frf-terracotta'
                        : 'font-semibold text-frf-forest hover:text-frf-terracotta'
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

          <ul className="flex items-center gap-6">
            {supportLinks.map((item) => {
              const active = isLinkActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`relative block py-2.5 text-xs transition-colors ${
                      active
                        ? 'font-bold text-frf-terracotta'
                        : 'font-medium text-frf-forest/70 hover:text-frf-terracotta'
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
              <p className="px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-frf-forest/50">
                Explore
              </p>
              <ul className="mt-2 space-y-1">
                {discoveryLinks.map((item) => {
                  const Icon = item.icon;
                  const active = isLinkActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex min-h-11 items-center justify-between rounded-lg px-3 text-sm transition-colors ${
                          active
                            ? 'bg-frf-cream font-bold text-frf-terracotta'
                            : 'font-semibold text-frf-forest hover:bg-frf-ivory'
                        }`}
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

              <p className="mt-5 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-frf-forest/50">
                Orders &amp; Support
              </p>
              <ul className="mt-2 space-y-1">
                {supportLinks.map((item) => {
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
                <li>
                  <Link
                    href="/account"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-11 items-center justify-between rounded-lg px-3 text-sm font-medium text-frf-forest hover:bg-frf-ivory"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <User className="h-4 w-4 text-frf-terracotta" />
                      <span>My Account &amp; Orders</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-frf-forest/35" />
                  </Link>
                </li>
              </ul>

              <div className="mt-5 border-t border-frf-forest/10 pt-4">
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
