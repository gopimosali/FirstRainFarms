import Image from 'next/image';
import Link from 'next/link';
import { CartDrawer } from '@/components/store/cart-drawer';
import { MobileBottomNav } from '@/components/store/mobile-bottom-nav';
import { StoreHeader } from '@/components/store/store-header';

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col pb-16 md:pb-0">
      <StoreHeader />
      <main className="flex-1">{children}</main>
      <CartDrawer />
      <MobileBottomNav />

      <footer className="border-t border-frf-ochre/20 bg-frf-forest-deep text-frf-cream">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-12 lg:px-8">
          <div className="md:col-span-5">
            <Image
              src="/brand/logos/logo-horizontal-dark.webp"
              alt="First Rain Farms"
              width={220}
              height={55}
              className="h-11 w-auto"
            />
            <p className="mt-4 font-accent text-base italic text-frf-ochre">
              Life Grows Here, Naturally.
            </p>
            <p className="mt-2.5 max-w-sm text-sm leading-relaxed text-frf-cream/75">
              Connecting verified Indian village farmers directly with families across India and
              worldwide via weekly Friday consolidated dispatches. Every pack carries a scannable QR
              origin certificate.
            </p>
            <div className="mt-5 flex flex-wrap gap-2 text-[11px] font-medium text-frf-cream/80">
              <span className="rounded-full border border-frf-cream/20 px-3 py-1">
                FSSAI Certified
              </span>
              <span className="rounded-full border border-frf-cream/20 px-3 py-1">
                100% Prepaid Fresh Dispatch
              </span>
              <span className="rounded-full border border-frf-cream/20 px-3 py-1">
                LUT Zero-Rated Exports
              </span>
            </div>
          </div>

          <div className="md:col-span-3">
            <h3 className="font-heading text-xs font-bold uppercase tracking-[0.2em] text-frf-ochre">
              Village Pantry
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-frf-cream/80">
              <li>
                <Link href="/collections/ghee-and-oils" className="hover:text-frf-ochre">
                  Pure Ghee &amp; Cold-Pressed Oils
                </Link>
              </li>
              <li>
                <Link href="/collections/spices-and-masalas" className="hover:text-frf-ochre">
                  Sun-Dried Spices &amp; Masalas
                </Link>
              </li>
              <li>
                <Link href="/collections/pickles-and-homemade" className="hover:text-frf-ochre">
                  Traditional Pickles &amp; Homemade Foods
                </Link>
              </li>
              <li>
                <Link href="/collections/grains-and-millets" className="hover:text-frf-ochre">
                  Grains &amp; Heirloom Millets
                </Link>
              </li>
              <li>
                <Link href="/collections/fresh-produce" className="hover:text-frf-ochre">
                  Local Fresh Produce
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="font-heading text-xs font-bold uppercase tracking-[0.2em] text-frf-ochre">
              Trust, Compliance &amp; Support
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-frf-cream/80">
              <li>
                <Link href="/policies/shipping" className="hover:text-frf-ochre">
                  Shipping &amp; Weekly Global Exports
                </Link>
              </li>
              <li>
                <Link href="/policies/refunds" className="hover:text-frf-ochre">
                  48-Hour Freshness &amp; Safe-Delivery Promise
                </Link>
              </li>
              <li>
                <Link href="/policies/privacy" className="hover:text-frf-ochre">
                  Privacy Policy (India DPDP Aligned)
                </Link>
              </li>
              <li>
                <Link href="/policies/terms" className="hover:text-frf-ochre">
                  Terms &amp; FSSAI Compliance
                </Link>
              </li>
              <li>
                <Link href="/design-system" className="hover:text-frf-ochre">
                  Brand Design System
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-frf-cream/12 px-4 py-4 text-center text-xs text-frf-cream/60">
          © {new Date().getFullYear()} First Rain Farms · FirstRainFarms.com · Seller of Record:
          First Rain Farms
        </div>
      </footer>
    </div>
  );
}
