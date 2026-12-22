import Image from 'next/image';
import Link from 'next/link';
import { ShieldCheck, Truck, Globe } from 'lucide-react';
import { CartDrawer } from '@/components/store/cart-drawer';
import { MobileBottomNav } from '@/components/store/mobile-bottom-nav';
import { StoreHeader } from '@/components/store/store-header';
import { getAnnouncementBarSettings } from '@/lib/settings/storefront-settings';

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const announcementBar = await getAnnouncementBarSettings();

  return (
    <div className="flex min-h-screen flex-col bg-frf-ivory pb-16 md:pb-0">
      <StoreHeader announcementBar={announcementBar} />
      <main className="flex-1">{children}</main>
      <CartDrawer />
      <MobileBottomNav />

      <footer className="border-t border-frf-forest/12 bg-frf-cream text-frf-forest">
        {/* Compact E-Commerce Assurances Strip */}
        <div className="border-b border-frf-forest/10 bg-white/70">
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-4 px-4 py-5 sm:grid-cols-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-frf-cream text-frf-terracotta">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-frf-forest">Free Pan-India Delivery</p>
                <p className="text-[11px] text-frf-forest/65">On prepaid orders above ₹999</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-frf-cream text-frf-terracotta">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-frf-forest">48-Hour Breakage Replacement</p>
                <p className="text-[11px] text-frf-forest/65">FSSAI verified · QR code on every pack</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-frf-cream text-frf-terracotta">
                <Globe className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-frf-forest">Weekly Friday Global Dispatch</p>
                <p className="text-[11px] text-frf-forest/65">US, UK, Canada, UAE &amp; Singapore (0% GST)</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-12 lg:px-8">
          <div className="md:col-span-4">
            <Image
              src="/brand/logos/logo-horizontal-light.webp"
              alt="First Rain Farms"
              width={200}
              height={50}
              className="h-10 w-auto"
            />
            <p className="mt-3 font-accent text-sm italic text-frf-terracotta">
              Life Grows Here, Naturally.
            </p>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-frf-forest/75">
              Connecting verified Indian village farmers directly with families across India and
              abroad. Small-batch ghee, cold-pressed oils, heirloom spices, pickles, and millets.
            </p>
            <div className="mt-4 flex flex-wrap gap-1.5 text-[11px] font-medium text-frf-forest/75">
              <span className="rounded-md border border-frf-forest/15 bg-white px-2.5 py-1">
                UPI · Cards · Netbanking
              </span>
              <span className="rounded-md border border-frf-forest/15 bg-white px-2.5 py-1">
                FSSAI Verified
              </span>
            </div>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-frf-forest">
              Shop Categories
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-xs font-medium text-frf-forest/80">
              <li>
                <Link href="/shop?category_slug=ghee-and-dairy" className="hover:text-frf-terracotta">
                  Ghee &amp; Traditional Dairy
                </Link>
              </li>
              <li>
                <Link href="/shop?category_slug=cold-pressed-oils" className="hover:text-frf-terracotta">
                  Cold-Pressed Oils
                </Link>
              </li>
              <li>
                <Link href="/shop?category_slug=spices-and-masalas" className="hover:text-frf-terracotta">
                  Spices, Masalas &amp; Podis
                </Link>
              </li>
              <li>
                <Link href="/shop?category_slug=herbal-and-leaf-powders" className="hover:text-frf-terracotta">
                  Herbal, Leaf &amp; Plant Powders
                </Link>
              </li>
              <li>
                <Link href="/shop?category_slug=pickles-and-chutneys" className="hover:text-frf-terracotta">
                  Traditional Pickles &amp; Chutneys
                </Link>
              </li>
              <li>
                <Link href="/shop?category_slug=grains-and-millets" className="hover:text-frf-terracotta">
                  Millets, Grains &amp; Pulses
                </Link>
              </li>
              <li>
                <Link href="/shop?category_slug=fresh-farm-produce" className="hover:text-frf-terracotta">
                  Fresh Farm Produce
                </Link>
              </li>
              <li>
                <Link href="/gifting" className="hover:text-frf-terracotta">
                  Combos &amp; Gift Boxes
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-frf-forest">
              Explore
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-xs font-medium text-frf-forest/80">
              <li>
                <Link href="/our-villages" className="hover:text-frf-terracotta">
                  Our Villages
                </Link>
              </li>
              <li>
                <Link href="/track" className="hover:text-frf-terracotta">
                  Track Order &amp; Batch QR
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-frf-terracotta">
                  Contact Us
                </Link>
              </li>
              <li>
                <Link href="/global-shipping" className="hover:text-frf-terracotta">
                  Global Shipping
                </Link>
              </li>
              <li>
                <Link href="/seasonal" className="hover:text-frf-terracotta">
                  Seasonal Harvests
                </Link>
              </li>
              <li>
                <Link href="/account" className="hover:text-frf-terracotta">
                  My Account &amp; Orders
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-frf-forest">
              Customer Care &amp; Policies
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-xs font-medium text-frf-forest/80">
              <li>
                <Link href="/policies/shipping" className="hover:text-frf-terracotta">
                  Shipping &amp; Dispatch Timelines
                </Link>
              </li>
              <li>
                <Link href="/policies/refunds" className="hover:text-frf-terracotta">
                  Returns &amp; 48h Damage Promise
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
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 text-[11px] text-frf-forest/65 sm:flex-row sm:px-6 lg:px-8">
            <span>© {new Date().getFullYear()} First Rain Farms · FirstRainFarms.com</span>
            <span>Seller of Record: First Rain Farms · 100% Prepaid Fresh Dispatch</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
