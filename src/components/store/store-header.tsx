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
import { usePathname, useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { getCopy, SUPPORTED_LOCALES } from '@/lib/i18n/translations';
import {
  DEFAULT_ANNOUNCEMENT_BAR_SETTINGS,
  type AnnouncementBarSettings,
} from '@/lib/settings/payment-links';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';
import { LanguageSelector } from './language-selector';

export function StoreHeader({
  announcementBar = DEFAULT_ANNOUNCEMENT_BAR_SETTINGS,
}: {
  announcementBar?: AnnouncementBarSettings;
} = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');

  const { language, setLanguage } = useDeliveryContextStore();
  const openDrawer = useCartDrawerStore((s) => s.openDrawer);
  const totalQuantity = useCartDrawerStore((s) => s.getTotalQuantity());
  const subtotalPaise = useCartDrawerStore((s) => s.getSubtotalPaise());

  const copy = getCopy(language);
  const isCatalogPage = pathname === '/shop' || pathname.startsWith('/collections/');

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
        setQuickSearchOpen(false);
      }
    }
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, []);

  function handleQuickSearch(e: FormEvent) {
    e.preventDefault();
    const q = quickQuery.trim();
    setQuickSearchOpen(false);
    setQuickQuery('');
    router.push(q ? `/shop?search_query=${encodeURIComponent(q)}` : '/shop');
  }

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
      {/* Slim Announcement Strip (Managed in /admin/settings) */}
      {announcementBar.enabled && announcementBar.text.trim().length > 0 && (
        <div className="border-b border-frf-forest/8 bg-frf-cream/80 px-4 py-1.5 text-center text-[11px] font-medium text-frf-forest/85">
          {announcementBar.link_url ? (
            announcementBar.link_url.startsWith('/') ? (
              <Link
                href={announcementBar.link_url}
                className="transition hover:text-frf-terracotta hover:underline"
              >
                {announcementBar.text}
              </Link>
            ) : (
              <a
                href={announcementBar.link_url}
                target="_blank"
                rel="noopener noreferrer"
                className="transition hover:text-frf-terracotta hover:underline"
              >
                {announcementBar.text}
              </a>
            )
          ) : (
            announcementBar.text
          )}
        </div>
      )}

      {/* Sleek Single-Row Header: Logo | 2-Zone Nav | Quick Search + Language + Account + Cart */}
      <div className="border-b border-frf-forest/10">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-3 sm:h-[68px] sm:px-6 lg:px-8">
          {/* Left: Mobile Menu + Logo + Primary Nav (Desktop) */}
          <div className="flex items-center gap-2 lg:gap-8">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-frf-forest hover:bg-frf-cream/70 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <Link href="/" className="flex shrink-0 items-center">
              <Image
                src="/brand/logos/logo-horizontal-light.webp"
                alt="First Rain Farms"
                width={200}
                height={50}
                priority
                className="h-8 w-auto sm:h-10"
              />
            </Link>

            <nav aria-label="Primary navigation" className="hidden items-center gap-6 lg:flex">
              {discoveryLinks.map((item) => {
                const active = isLinkActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`relative whitespace-nowrap py-1 text-[13px] transition-colors ${
                      active
                        ? 'font-bold text-frf-terracotta'
                        : 'font-semibold text-frf-forest hover:text-frf-terracotta'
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
          </div>

          {/* Right: Support Links + Quick Search (hidden on /shop where full search lives) + Language + Account + Cart */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <div className="mr-1 hidden items-center gap-4 border-r border-frf-forest/12 pr-4 xl:flex">
              {supportLinks.map((item) => {
                const active = isLinkActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`whitespace-nowrap text-xs transition-colors ${
                      active
                        ? 'font-bold text-frf-terracotta'
                        : 'font-medium text-frf-forest/70 hover:text-frf-terracotta'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>

            {!isCatalogPage && (
              <button
                type="button"
                aria-label="Search harvests"
                aria-expanded={quickSearchOpen}
                onClick={() => setQuickSearchOpen((v) => !v)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-frf-forest/15 text-frf-forest transition-colors hover:border-frf-forest hover:bg-frf-ivory"
              >
                {quickSearchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
              </button>
            )}

            <div className="sm:hidden">
              <LanguageSelector compact />
            </div>
            <div className="hidden sm:block">
              <LanguageSelector />
            </div>

            <Link
              href="/account"
              aria-label="Account"
              className="hidden h-10 items-center gap-1.5 rounded-lg border border-frf-forest/15 px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-forest hover:bg-frf-ivory sm:inline-flex"
            >
              <User className="h-4 w-4 text-frf-terracotta" />
              <span className="hidden md:inline">Account</span>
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

        {/* Clean Expandable Quick-Search Bar (Only on non-shop pages — zero duplication on /shop!) */}
        {!isCatalogPage && quickSearchOpen && (
          <div className="border-t border-frf-forest/10 bg-frf-ivory/75 px-4 py-3">
            <form onSubmit={handleQuickSearch} className="mx-auto max-w-2xl">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-frf-forest/45" />
                <input
                  type="search"
                  autoFocus
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  placeholder="Search A2 cow ghee, groundnut oil, turmeric, pickles, millets..."
                  className="h-11 w-full rounded-xl border border-frf-forest/18 bg-white pl-10 pr-24 text-sm text-frf-forest focus:border-frf-forest focus:outline-none"
                />
                <button
                  type="submit"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-frf-forest px-3.5 py-1.5 text-xs font-bold text-white hover:bg-frf-terracotta"
                >
                  Search
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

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
