export type EditorSectionId =
  | 'general'
  | 'details'
  | 'media'
  | 'price'
  | 'variations'
  | 'inventory'
  | 'shipping'
  | 'seo'
  | 'advanced';

export interface EditorSectionMeta {
  id: EditorSectionId;
  label: string;
  shortHint: string;
  optional?: boolean;
}

export const EDITOR_SECTIONS: EditorSectionMeta[] = [
  { id: 'general', label: 'General', shortHint: 'Name, story & product type' },
  { id: 'details', label: 'Product Details', shortHint: 'Ingredients, origin & shelf life' },
  { id: 'media', label: 'Photos & Videos', shortHint: 'Upload or pick product photos' },
  { id: 'price', label: 'Price', shortHint: 'Selling price, MRP & GST tax' },
  {
    id: 'variations',
    label: 'Options & Variations',
    shortHint: 'Multiple sizes or pack types',
    optional: true,
  },
  { id: 'inventory', label: 'Stock & Inventory', shortHint: 'Quantity, code & harvest batch' },
  { id: 'shipping', label: 'Delivery & Shipping', shortHint: 'Weight, packaging & export' },
  {
    id: 'seo',
    label: 'Search Engine Settings',
    shortHint: 'Web address & Google preview',
    optional: true,
  },
  {
    id: 'advanced',
    label: 'Advanced Settings',
    shortHint: 'Shelf-life buffers & country rules',
    optional: true,
  },
];

export type PackagingType = 'GLASS_JAR' | 'PET_EXPORT' | 'TIN' | 'POUCH' | 'BOX';

export interface VariantDraft {
  id?: string;
  label: string;
  sku: string;
  packagingType: PackagingType;
  imageUrl: string;
  isTrialSize: boolean;
  mrpRupees: string;
  salePriceRupees: string;
  hsnCode: string;
  gstRateBps: number;
  netWeightGrams: string;
  grossWeightGrams: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  shippingProfileId: string;
  isActive: boolean;
  isMadeToOrder: boolean;
  madeToOrderDispatchDays: string;
  harvestWindowCapacity: string;
  openingStock: string;
  batchCode: string;
  harvestDate: string;
  expiryDate: string;
}

export interface ProductJourneyStepDraft {
  label: string;
  title: string;
  narrative: string;
  whyItMatters: string;
  imageUrl: string;
  caption: string;
}

export interface ProductEditorInitialData {
  id?: string;
  title: string;
  slug: string;
  subtitle: string;
  descriptionMd: string;
  ingredients: string;
  categoryId: string;
  vendorId: string;
  villageOrigin: string;
  stateOrigin: string;
  storageInstructions: string;
  shelfLifeDays: number;
  minShippableDays: number;
  minShippableDaysIntl: number;
  isExportEligible: boolean;
  exportHsCode: string;
  restrictedCountryCodes: string[];
  imageUrls: string[];
  journeySteps?: ProductJourneyStepDraft[];
  isSeasonal?: boolean;
  seasonLabel?: string;
  seasonStartsOn?: string;
  seasonEndsOn?: string;
  estimatedDispatchDate?: string;
  approvalStatus: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'ARCHIVED';
  mtoAvailableTotal?: number;
  variants: VariantDraft[];
}

export interface EditorSelectOption {
  id: string;
  name: string;
  meta?: string;
}

export interface EditorMediaOption {
  url: string;
  filename: string;
  altText?: string;
}

export function slugifyProductName(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
}

export function generateSkuFromParts(
  title: string,
  label: string,
  originOrVendor?: string,
): string {
  const prefix =
    title
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 6) || 'PROD';
  const suffix =
    label
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 6) || 'STD';
  const originSegment = (originOrVendor ?? '').split(',')[0] ?? '';
  const originCode = originSegment
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 4);

  return originCode ? `FRF-${originCode}-${prefix}-${suffix}` : `FRF-${prefix}-${suffix}`;
}

/**
 * Ensures a generated SKU does not collide with any existing SKU (active or archived)
 * on the same product by appending -2, -3, ... when needed.
 */
export function ensureUniqueSku(baseSku: string, takenSkus: ReadonlySet<string>): string {
  const normalizedBase = baseSku.trim().toUpperCase();
  if (!takenSkus.has(normalizedBase)) return normalizedBase;
  for (let n = 2; n <= 99; n++) {
    const candidate = `${normalizedBase}-${n}`;
    if (!takenSkus.has(candidate)) return candidate;
  }
  return `${normalizedBase}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

/**
 * Generates Cartesian product combinations from option groups (e.g. ["250g", "500g"] x ["Glass Jar", "PET"]).
 */
export function generateVariationCombinations(groups: Array<{ name: string; values: string[] }>): string[] {
  const cleanGroups = groups
    .map((g) => g.values.map((v) => v.trim()).filter(Boolean))
    .filter((vals) => vals.length > 0);
  if (cleanGroups.length === 0) return [];

  let combos: string[] = [''];
  for (const vals of cleanGroups) {
    const next: string[] = [];
    for (const prefix of combos) {
      for (const val of vals) {
        next.push(prefix ? `${prefix} · ${val}` : val);
      }
    }
    combos = next;
  }
  return combos.slice(0, 24);
}
