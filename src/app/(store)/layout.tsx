import Image from 'next/image';
import Link from 'next/link';
import { CartDrawer } from '@/components/store/cart-drawer';
import { MobileBottomNav } from '@/components/store/mobile-bottom-nav';
import { StoreHeader } from '@/components/store/store-header';

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-white pb-16 md:pb-0">
      <StoreHeader />
      <main className="flex-1">{children}</main>
      <CartDrawer />
      <MobileBottomNav />

      <footer className="border-t border-frf-forest/12 bg-frf-cream-light text-frf-forest">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-12 lg:px-8">
          <div className="md:col-span-5">
            <Image
              src="/brand/logos/logo-horizontal-light.webp"
              alt="First Rain Farms"
              width={200}
              height={50}
              className="h-9 w-auto"
            />
            <p className="mt-3 font-accent text-sm italic text-frf-terracotta">
              Life Grows Here, Naturally.
            </p>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-frf-forest/70">
              Direct-from-village Indian staples packed in small batches with scannable QR harvest
              traceability. Shipped across India daily and worldwide every Friday.
            </p>
            <p className="mt-4 font-mono text-[11px] uppercase tracking-wider text-frf-forest/55">
              FSSAI Certified · Prepaid Fresh Dispatch · LUT Zero-Rated Exports
            </p>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.18em] text-frf-forest/55">
              Shop Market
            </h3>
            <ul className="mt-3.5 space-y-2 text-xs font-medium text-frf-forest/80">
              <li>
                <Link href="/collections/ghee-and-oils" className="hover:text-frf-terracotta">
                  Ghee &amp; Cold-Pressed Oils
                </Link>
              </li>
              <li>
                <Link href="/collections/spices-and-masalas" className="hover:text-frf-terracotta">
                  Sun-Dried Spices &amp; Masalas
                </Link>
              </li>
              <li>
                <Link href="/collections/pickles-and-homemade" className="hover:text-frf-terracotta">
                  Village Pickles &amp; Homemade
                </Link>
              </li>
              <li>
                <Link href="/collections/grains-and-millets" className="hover:text-frf-terracotta">
                  Unpolished Grains &amp; Millets
                </Link>
              </li>
              <li>
                <Link href="/gifting" className="hover:text-frf-terracotta">
                  Combos &amp; Gifting
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.18em] text-frf-forest/55">
              Information &amp; Compliance
            </h3>
            <ul className="mt-3.5 space-y-2 text-xs font-medium text-frf-forest/80">
              <li>
                <Link href="/global-shipping" className="hover:text-frf-terracotta">
                  Weekly Friday Global Shipping
                </Link>
              </li>
              <li>
                <Link href="/our-villages" className="hover:text-frf-terracotta">
                  Our Village Producers
                </Link>
              </li>
              <li>
                <Link href="/policies/shipping" className="hover:text-frf-terracotta">
                  Shipping &amp; Dispatch Policy
                </Link>
              </li>
              <li>
                <Link href="/policies/refunds" className="hover:text-frf-terracotta">
                  48-Hour Freshness &amp; Replacement
                </Link>
              </li>
              <li>
                <Link href="/policies/privacy" className="hover:text-frf-terracotta">
                  Privacy Policy (DPDP)
                </Link>
              </li>
              <li>
                <Link href="/policies/terms" className="hover:text-frf-terracotta">
                  Terms &amp; FSSAI Details
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-frf-forest/10 px-4 py-4">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 text-[11px] text-frf-forest/55 sm:flex-row sm:px-6 lg:px-8">
            <span>© {new Date().getFullYear()} First Rain Farms · FirstRainFarms.com</span>
            <span>Seller of Record: First Rain Farms</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
