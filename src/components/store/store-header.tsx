'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Globe, MapPin, Menu, ShoppingBag, X } from 'lucide-react';
import { useState } from 'react';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

const NAV_LINKS = [
  { href: '/collections/ghee-and-oils', label: 'Ghee & Oils' },
  { href: '/collections/spices-and-masalas', label: 'Spices' },
  { href: '/collections/pickles-and-homemade', label: 'Pickles' },
  { href: '/collections/grains-and-millets', label: 'Millets' },
  { href: '/design-system', label: 'Brand Kit' },
];

export function StoreHeader() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { destination_country_code, delivery_pincode, setDeliveryLocation } =
    useDeliveryContextStore();
  const openDrawer = useCartDrawerStore((s) => s.openDrawer);
  const totalQuantity = useCartDrawerStore((s) => s.getTotalQuantity());

  const isExport = destination_country_code !== 'IN';

  return (
    <header className="sticky top-0 z-40 border-b border-frf-forest/15 bg-frf-cream/95 backdrop-blur-sm">
      {/* Dynamic Announcement Bar */}
      <div className="bg-frf-forest px-4 py-2 text-center text-xs font-medium tracking-wide text-frf-cream">
        {isExport ? (
          <span>
            Weekly International Dispatch ({destination_country_code}) · Order before Wednesday
            23:59 IST to join Friday&apos;s consolidated hub shipment
          </span>
        ) : (
          <span>
            Free eco-safe shipping across India above ₹999 · Small-batch village harvests with QR
            origin traceability
          </span>
        )}
      </div>

      {/* Main Sticky Nav */}
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-md p-2 text-frf-forest hover:bg-frf-forest/10 lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <Link href="/" className="flex items-center">
            <Image
              src="/brand/logos/logo-horizontal-light.webp"
              alt="First Rain Farms"
              width={200}
              height={50}
              priority
              className="h-10 w-auto sm:h-11"
            />
          </Link>
        </div>

        <nav className="hidden items-center gap-7 lg:flex">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-frf-forest/85 transition-colors hover:text-frf-terracotta"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Quick India / International Toggle Pill */}
          <button
            type="button"
            onClick={() =>
              setDeliveryLocation({
                destination_country_code: isExport ? 'IN' : 'US',
                delivery_pincode: isExport ? '500081' : null,
              })
            }
            title="Switch delivery region (India / International Weekly Export)"
            className="inline-flex items-center gap-1.5 rounded-full border border-frf-forest/20 bg-white/60 px-3 py-1.5 text-xs font-medium text-frf-forest transition-colors hover:border-frf-terracotta"
          >
            {isExport ? (
              <>
                <Globe className="h-3.5 w-3.5 text-frf-terracotta" />
                <span>{destination_country_code} · Export</span>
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
            aria-label="Open shopping cart"
            className="relative inline-flex items-center gap-1.5 rounded-full bg-frf-forest px-3.5 py-2 text-xs font-medium text-frf-cream transition-colors hover:bg-frf-terracotta"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="hidden sm:inline">Cart</span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-frf-ochre px-1 text-[11px] font-bold text-frf-forest">
              {totalQuantity}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Nav Drawer */}
      {mobileMenuOpen && (
        <nav className="border-t border-frf-forest/15 bg-frf-cream px-4 py-3 lg:hidden">
          <ul className="flex flex-col gap-2">
            {NAV_LINKS.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block rounded-md px-3 py-2 text-sm font-medium text-frf-forest hover:bg-frf-forest/10"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
