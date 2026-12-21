'use client';

import Link from 'next/link';
import { Home, QrCode, ShoppingBag, Store } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { getCopy } from '@/lib/i18n/translations';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

export function MobileBottomNav() {
  const pathname = usePathname();
  const language = useDeliveryContextStore((s) => s.language);
  const openDrawer = useCartDrawerStore((s) => s.openDrawer);
  const totalQuantity = useCartDrawerStore((s) => s.getTotalQuantity());
  const copy = getCopy(language);

  if (pathname.startsWith('/products/')) return null;

  const isHome = pathname === '/';
  const isShop = pathname === '/shop' || pathname.startsWith('/collections');
  const isTrack = pathname.startsWith('/track') || pathname.startsWith('/batch');

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-frf-forest/12 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <div className="grid h-16 grid-cols-4 items-center px-2">
        <Link
          href="/"
          className={`flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium ${
            isHome ? 'text-frf-forest font-semibold' : 'text-frf-forest/55'
          }`}
        >
          <Home className="h-5 w-5" strokeWidth={isHome ? 2.2 : 1.75} />
          <span>{copy.nav.home}</span>
        </Link>

        <Link
          href="/shop"
          className={`flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium ${
            isShop ? 'text-frf-forest font-semibold' : 'text-frf-forest/55'
          }`}
        >
          <Store className="h-5 w-5" strokeWidth={isShop ? 2.2 : 1.75} />
          <span>Shop</span>
        </Link>

        <Link
          href="/track"
          className={`flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium ${
            isTrack ? 'text-frf-forest font-semibold' : 'text-frf-forest/55'
          }`}
        >
          <QrCode className="h-5 w-5" strokeWidth={isTrack ? 2.2 : 1.75} />
          <span>Track</span>
        </Link>

        <button
          type="button"
          onClick={openDrawer}
          className="relative flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium text-frf-forest/75"
        >
          <span className="relative">
            <ShoppingBag className="h-5 w-5" strokeWidth={1.75} />
            {totalQuantity > 0 && (
              <span className="absolute -right-2 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-md bg-frf-terracotta px-1 text-[10px] font-bold tabular-nums text-white">
                {totalQuantity}
              </span>
            )}
          </span>
          <span>{copy.nav.basket}</span>
        </button>
      </div>
    </nav>
  );
}
