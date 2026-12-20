'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  ChevronDown,
  Globe,
  MapPin,
  Menu,
  QrCode,
  Search,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { getCopy, SUPPORTED_LOCALES } from '@/lib/i18n/translations';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';
import { LanguageSelector } from './language-selector';

export function StoreHeader() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [shopMenuOpen, setShopMenuOpen] = useState(false);
  const shopMenuRef = useRef<HTMLDivElement>(null);

  const { destination_country_code, delivery_pincode, language, setDeliveryLocation, setLanguage } =
    useDeliveryContextStore();
  const openDrawer = useCartDrawerStore((s) => s.openDrawer);
  const totalQuantity = useCartDrawerStore((s) => s.getTotalQuantity());

  const copy = getCopy(language);
  const isExport = destination_country_code !== 'IN';

  // Primary site navigation — scalable, non-product links
  const primaryNavLinks = [
    { href: '/#our-story', label: copy.nav.ourFarmers },
    { href: '/batch/FRF-GHE-2612A', label: copy.nav.traceQr },
    { href: '/#weekly-export', label: copy.nav.worldShipping },
    { href: '/policies/shipping', label: copy.nav.policies },
  ];

  // Categories live inside the Shop dropdown & mobile drawer — never cluttering top nav
  const categoryLinks = [
    { href: '/collections/all', label: copy.nav.shopAll },
    { href: '/collections/ghee-and-oils', label: copy.nav.gheeOils },
    { href: '/collections/spices-and-masalas', label: copy.nav.spices },
    { href: '/collections/pickles-and-homemade', label: copy.nav.pickles },
    { href: '/collections/grains-and-millets', label: copy.nav.millets },
  ];

  const curatedShortcuts = [
    { href: '/collections/all?is_trial=true', label: copy.nav.trialPacks },
    { href: '/collections/all?is_export_eligible=true', label: copy.nav.exportReady },
  ];

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (shopMenuRef.current && !shopMenuRef.current.contains(event.target as Node)) {
        setShopMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const isShopActive = pathname.startsWith('/collections') || pathname.startsWith('/products');

  return (
    <header className="sticky top-0 z-40 border-b border-frf-forest/12 bg-frf-cream/92 backdrop-blur-md">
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
        <div className="flex items-center gap-1 sm:gap-3">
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
              className="h-8 w-auto sm:h-11"
            />
          </Link>
        </div>

        {/* Desktop Nav Links (Clean, Scalable Site Sections — No Individual Products) */}
        <nav aria-label="Main navigation" className="hidden items-center gap-7 lg:flex">
          {/* Shop Dropdown Trigger */}
          <div ref={shopMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={shopMenuOpen}
              aria-haspopup="menu"
              onClick={() => setShopMenuOpen((v) => !v)}
              className={`relative inline-flex items-center gap-1 py-1 text-sm font-medium transition-colors ${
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
                className="absolute left-0 top-full z-50 mt-3 w-72 rounded-2xl border border-frf-forest/15 bg-frf-cream-light p-4 shadow-xl"
              >
                <p className="px-2.5 text-[10px] font-semibold uppercase tracking-widest text-frf-terracotta">
                  {copy.nav.browseCategories}
                </p>
                <ul className="mt-1.5 space-y-0.5">
                  {categoryLinks.map((cat) => (
                    <li key={cat.href}>
                      <Link
                        href={cat.href}
                        role="menuitem"
                        onClick={() => setShopMenuOpen(false)}
                        className="flex items-center justify-between rounded-xl px-2.5 py-2 text-sm font-medium text-frf-forest transition-colors hover:bg-frf-cream hover:text-frf-terracotta"
                      >
                        <span>{cat.label}</span>
                        <span className="text-xs text-frf-forest/35">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 border-t border-frf-forest/10 pt-3">
                  <div className="flex flex-wrap gap-1.5 px-1">
                    {curatedShortcuts.map((shortcut) => (
                      <Link
                        key={shortcut.href}
                        href={shortcut.href}
                        role="menuitem"
                        onClick={() => setShopMenuOpen(false)}
                        className="rounded-full border border-frf-forest/20 bg-white px-3 py-1 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta"
                      >
                        {shortcut.label}
                      </Link>
                    ))}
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
                className={`relative py-1 text-sm font-medium transition-colors ${
                  active
                    ? 'text-frf-terracotta'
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
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link
            href="/collections/all"
            aria-label="Search products"
            className="hidden h-10 w-10 items-center justify-center rounded-full text-frf-forest/80 transition-colors hover:bg-frf-forest/8 hover:text-frf-terracotta sm:inline-flex"
          >
            <Search className="h-4.5 w-4.5" />
          </Link>

          {/* Language Selector (compact on mobile, full native name on sm+) */}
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
          <aside className="relative z-10 flex h-full w-[85vw] max-w-xs flex-col bg-frf-cream shadow-2xl">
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

            <nav className="flex-1 overflow-y-auto px-4 py-5">
              {/* Mobile Language Picker Chips */}
              <div className="mb-5 px-2">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-frf-terracotta">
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

              {/* Primary Site Menu */}
              <p className="px-3 text-[11px] font-semibold uppercase tracking-widest text-frf-terracotta">
                Menu
              </p>
              <ul className="mt-2 space-y-1">
                <li>
                  <Link
                    href="/collections/all"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-11 items-center justify-between rounded-xl px-3 text-base font-semibold text-frf-forest transition-colors hover:bg-frf-forest/8"
                  >
                    <span>{copy.nav.shop}</span>
                    <span className="text-frf-forest/35">→</span>
                  </Link>
                </li>
                {primaryNavLinks.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex min-h-11 items-center justify-between rounded-xl px-3 text-base font-medium text-frf-forest transition-colors hover:bg-frf-forest/8"
                    >
                      <span>{item.label}</span>
                      <span className="text-frf-forest/35">→</span>
                    </Link>
                  </li>
                ))}
              </ul>

              {/* Secondary Browse by Category Pills */}
              <div className="mt-5 border-t border-frf-forest/12 pt-5">
                <p className="px-3 text-[11px] font-semibold uppercase tracking-widest text-frf-terracotta">
                  {copy.nav.browseCategories}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2 px-2">
                  {categoryLinks.slice(1).map((cat) => (
                    <Link
                      key={cat.href}
                      href={cat.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="inline-flex min-h-9 items-center rounded-full border border-frf-forest/20 bg-white/80 px-3.5 text-xs font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta"
                    >
                      {cat.label}
                    </Link>
                  ))}
                  {curatedShortcuts.map((shortcut) => (
                    <Link
                      key={shortcut.href}
                      href={shortcut.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="inline-flex min-h-9 items-center rounded-full border border-frf-terracotta/30 bg-frf-cream-light px-3.5 text-xs font-semibold text-frf-terracotta"
                    >
                      {shortcut.label}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="mt-6 rounded-2xl border border-frf-forest/15 bg-frf-cream-dark/55 p-4">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-frf-forest">
                  <QrCode className="h-4 w-4 text-frf-terracotta" />
                  Scan Your Pack QR
                </p>
                <p className="mt-1 text-xs leading-relaxed text-frf-forest/75">
                  Check harvest dates, village origin &amp; FSSAI purity details.
                </p>
                <Link
                  href="/batch/FRF-GHE-2612A"
                  onClick={() => setMobileMenuOpen(false)}
                  className="mt-3 inline-flex rounded-full bg-frf-forest px-4 py-2 text-xs font-semibold text-frf-cream"
                >
                  Open Sample Batch
                </Link>
              </div>
            </nav>

            <div className="border-t border-frf-forest/15 px-5 py-4 text-xs text-frf-forest/70">
              <p className="font-accent italic text-frf-terracotta">Life Grows Here, Naturally.</p>
              <p className="mt-1">Prepaid-only · Direct from Indian Villages</p>
            </div>
          </aside>
        </div>
      )}
    </header>
  );
}
