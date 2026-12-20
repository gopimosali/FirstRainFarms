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

  // On PDP, the dedicated sticky Buy Bar occupies the bottom thumb zone
  if (pathname.startsWith('/products/')) return null;

  const isHome = pathname === '/';
  const isShop = pathname.startsWith('/collections');
  const isTrace = pathname.startsWith('/batch');

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-frf-forest/15 bg-frf-cream/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <div className="grid h-16 grid-cols-4 items-center px-2">
        <Link
          href="/"
          className={`flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-semibold ${
            isHome ? 'text-frf-terracotta' : 'text-frf-forest/70'
          }`}
        >
          <Home className="h-5 w-5" />
          <span>{copy.nav.home}</span>
        </Link>

        <Link
          href="/collections/all"
          className={`flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-semibold ${
            isShop ? 'text-frf-terracotta' : 'text-frf-forest/70'
          }`}
        >
          <Store className="h-5 w-5" />
          <span>{copy.nav.harvests}</span>
        </Link>

        <Link
          href="/batch/FRF-GHE-2612A"
          className={`flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-semibold ${
            isTrace ? 'text-frf-terracotta' : 'text-frf-forest/70'
          }`}
        >
          <QrCode className="h-5 w-5" />
          <span>{copy.nav.tracePack}</span>
        </Link>

        <button
          type="button"
          onClick={openDrawer}
          className="relative flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-semibold text-frf-forest/80"
        >
          <span className="relative">
            <ShoppingBag className="h-5 w-5" />
            {totalQuantity > 0 && (
              <span className="absolute -right-2 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-frf-terracotta px-1 text-[10px] font-bold tabular-nums text-frf-cream">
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
