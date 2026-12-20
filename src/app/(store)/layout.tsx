import Image from 'next/image';
import Link from 'next/link';
import { CartDrawer } from '@/components/store/cart-drawer';
import { StoreHeader } from '@/components/store/store-header';

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <StoreHeader />
      <main className="flex-1">{children}</main>
      <CartDrawer />

      <footer className="border-t border-frf-forest/20 bg-frf-forest text-frf-cream">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-4 lg:px-8">
          <div className="md:col-span-2">
            <Image
              src="/brand/logos/logo-horizontal-dark.webp"
              alt="First Rain Farms"
              width={220}
              height={55}
              className="h-11 w-auto"
            />
            <p className="mt-4 max-w-md font-accent text-sm italic text-frf-ochre">
              Life Grows Here, Naturally.
            </p>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-frf-cream/80">
              Connecting verified Indian village farmers directly with families across India and
              worldwide via weekly consolidated dispatches. Every jar carries a scannable QR batch
              origin code.
            </p>
          </div>

          <div>
            <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-frf-ochre">
              Shop Harvests
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-frf-cream/80">
              <li>Pure Ghee &amp; Cold-Pressed Oils</li>
              <li>Sun-Dried Spices &amp; Masalas</li>
              <li>Traditional Pickles &amp; Homemade Foods</li>
              <li>Grains &amp; Heirloom Millets</li>
              <li>Local Fresh Produce</li>
            </ul>
          </div>

          <div>
            <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-frf-ochre">
              Trust &amp; Policies
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-frf-cream/80">
              <li>
                <Link href="/design-system" className="hover:text-frf-ochre">
                  Brand Design System
                </Link>
              </li>
              <li>Shipping &amp; Weekly Exports</li>
              <li>48-Hour Glass-Jar Breakage Policy</li>
              <li>Privacy Policy (DPDP Ready)</li>
              <li>Terms &amp; FSSAI Compliance</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-frf-cream/15 px-4 py-4 text-center text-xs text-frf-cream/65">
          © {new Date().getFullYear()} First Rain Farms · FirstRainFarms.com · Seller of Record:
          First Rain Farms
        </div>
      </footer>
    </div>
  );
}
