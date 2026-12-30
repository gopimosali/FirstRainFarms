import { FarmProcessGuide } from '@/components/store/farm-process-guide';
import { HomeHero } from '@/components/store/home-hero';
import { HomeMarketShelf } from '@/components/store/home-market-shelf';
import { getAllApprovedProducts } from '@/lib/catalog/queries';
import { getPaymentSupportSettings } from '@/lib/settings/storefront-settings';

export const revalidate = 300; // ISR storefront refresh

export default async function HomePage() {
  const [products, paymentSupport] = await Promise.all([
    getAllApprovedProducts(),
    getPaymentSupportSettings(),
  ]);

  const liveBatches = products
    .flatMap((p) => {
      const firstVariant = p.variants[0];
      const firstBatch = firstVariant?.batches[0];
      if (!firstVariant || !firstBatch) return [];
      return [
        {
          batchCode: firstBatch.batchCode,
          productTitle: p.title,
          village: p.villageOrigin,
          harvestDate: firstBatch.harvestDate,
        },
      ];
    })
    .slice(0, 4);

  return (
    <div className="bg-frf-ivory">
      {/* 1. WARM, APPETIZING E-COMMERCE SPLIT HERO */}
      <HomeHero />

      {/* 2. VISUAL CATEGORY TILES + INSTANT-SHOPPABLE PRODUCT GRID WITH SORTING */}
      <HomeMarketShelf products={products} whatsappNumber={paymentSupport.whatsapp_number} />

      {/* 3. STRUCTURED TRANSPARENCY: 5-STEP PROCESS + COMPARISON + COMBOS/EXPORT + BUYER FAQ */}
      <FarmProcessGuide liveBatches={liveBatches} />
    </div>
  );
}
