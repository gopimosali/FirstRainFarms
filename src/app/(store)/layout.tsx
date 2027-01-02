import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ShieldCheck, Sprout, Truck } from 'lucide-react';
import { BrandedQrGraphic } from '@/components/store/branded-qr';
import { CartDrawer } from '@/components/store/cart-drawer';
import { MobileBottomNav } from '@/components/store/mobile-bottom-nav';
import { StoreHeader } from '@/components/store/store-header';
import { computeCategoryProductCounts } from '@/lib/catalog/categories';
import { getActiveCategories, getAllApprovedProducts } from '@/lib/catalog/queries';
import { getAnnouncementBarSettings } from '@/lib/settings/storefront-settings';

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [announcementBar, activeCategories, approvedProducts] = await Promise.all([
    getAnnouncementBarSettings(),
    getActiveCategories(),
    getAllApprovedProducts(),
  ]);
  const categoryCounts = computeCategoryProductCounts(approvedProducts);
  const footerCategories = activeCategories
    .filter((c) => !c.parentId && (categoryCounts[c.slug] ?? 0) > 0)
    .slice(0, 7);
  const hasTrialOrComboCatalog =
    approvedProducts.length >= 3 ||
    approvedProducts.some((p) => p.variants.some((v) => v.isTrialSize));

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
                <p className="text-xs font-bold text-frf-forest">24-Hour Replacement Promise</p>
                <p className="text-[11px] text-frf-forest/65">Depends on product · Quick photo support</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-frf-cream text-frf-terracotta">
                <Sprout className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-frf-forest">Direct from Village Farms</p>
                <p className="text-[11px] text-frf-forest/65">Fresh small-batch harvests · Zero middlemen</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-4">
            <Image
              src="/brand/logos/logo-horizontal-light.webp"
              alt="First Rain Farms"
              width={160}
              height={40}
              sizes="160px"
              className="h-10 w-[160px] object-contain object-left"
            />
            <p className="mt-3 font-accent text-sm italic text-frf-terracotta">
              Life Grows Here, Naturally.
            </p>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-frf-forest/75">
              Connecting verified Indian village farmers directly with families across India and
              abroad. Thoughtfully sourced seasonal farm harvests and traditional village foods.
            </p>
            <div className="mt-4 flex flex-wrap gap-1.5 text-[11px] font-medium text-frf-forest/75">
              <span className="rounded-md border border-frf-forest/15 bg-white px-2.5 py-1">
                UPI · Cards · Netbanking
              </span>
              <span className="rounded-md border border-frf-forest/15 bg-white px-2.5 py-1">
                Quality-Checked Freshness
              </span>
            </div>
          </div>

          <div className="lg:col-span-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-frf-forest">
              Shop Categories
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-xs font-medium text-frf-forest/80">
              {footerCategories.map((cat) => (
                <li key={cat.slug}>
                  <Link href={`/collections/${cat.slug}`} className="hover:text-frf-terracotta">
                    {cat.name}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/shop" className="hover:text-frf-terracotta">
                  Shop All Harvests
                </Link>
              </li>
              {hasTrialOrComboCatalog && (
                <li>
                  <Link href="/gifting" className="hover:text-frf-terracotta">
                    Combos &amp; Gift Boxes
                  </Link>
                </li>
              )}
            </ul>
          </div>

          <div className="lg:col-span-2">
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
                <Link href="/brand" className="hover:text-frf-terracotta">
                  Brand &amp; Press Kit
                </Link>
              </li>
              <li>
                <Link href="/track" className="hover:text-frf-terracotta">
                  Track Your Order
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

          <div className="lg:col-span-3">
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
                  Returns &amp; 24h Replacement Policy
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

            <div className="mt-5 flex items-center gap-3.5 rounded-xl border border-frf-forest/12 bg-white/85 p-3 shadow-2xs">
              <BrandedQrGraphic
                value="https://firstrainfarms.com"
                title="Scan to open FirstRainFarms.com"
                background="white"
                sizeClass="h-[74px] w-[74px]"
                margin={2}
              />
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-frf-forest">
                  Scan &amp; Share
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-frf-forest/70">
                  Open FirstRainFarms.com on your phone or share with family.
                </p>
                <Link
                  href="/brand#qr-codes"
                  className="-my-1 mt-0.5 inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-frf-terracotta hover:underline"
                >
                  Print QR Kit
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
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
