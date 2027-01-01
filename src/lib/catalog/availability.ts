import type { StorefrontVariant } from './types';

export const ADD_TO_CART_LABEL = 'Add to Cart';
export const ADDED_TO_CART_LABEL = 'Added to Cart';
export const OUT_OF_STOCK_LABEL = 'Out of Stock';

export function getVariantAvailableQty(
  variant: Pick<StorefrontVariant, 'isMadeToOrder' | 'madeToOrderAvailable' | 'batches'>,
): number {
  return variant.isMadeToOrder
    ? (variant.madeToOrderAvailable ?? 0)
    : variant.batches.reduce((sum, batch) => sum + batch.available, 0);
}

export function isVariantOutOfStock(
  variant: Pick<StorefrontVariant, 'isMadeToOrder' | 'madeToOrderAvailable' | 'batches'>,
  isSeasonClosed = false,
): boolean {
  if (isSeasonClosed) return false;
  return getVariantAvailableQty(variant) <= 0;
}

export function getDefaultStorefrontVariant(
  variants: StorefrontVariant[],
  preferredSku?: string | null,
): StorefrontVariant | undefined {
  if (preferredSku) {
    const matched = variants.find((variant) => variant.sku === preferredSku);
    if (matched) return matched;
  }
  return variants.find((variant) => getVariantAvailableQty(variant) > 0) ?? variants[0];
}

export function formatCompactVariantLabel(label: string): string {
  return label
    .replace(' (Leak-Proof)', '')
    .replace(' Glass Jar', '')
    .replace(' Export Food-Grade Tin', ' Tin');
}
