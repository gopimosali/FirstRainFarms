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
  { id: 'general', label: 'General', shortHint: 'Name, description & category' },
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

export const CREATE_PRODUCT_STEPS = [
  'general',
  'details',
  'price',
  'shipping',
  'media',
] as const satisfies readonly EditorSectionId[];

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
  openingStock: string;
  batchCode: string;
  harvestDate: string;
  expiryDate: string;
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
  approvalStatus: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'ARCHIVED';
  variants: VariantDraft[];
}

export interface EditorSelectOption {
  id: string;
  name: string;
  meta?: string;
}

export interface EditorProducerOption extends EditorSelectOption {
  village?: string;
  state?: string;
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

export function generateSkuFromParts(title: string, label: string): string {
  const prefix = title
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 6) || 'PROD';
  const suffix = label
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 6) || 'STD';
  return `FRF-${prefix}-${suffix}`;
}

export function parseEditorPricePaise(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(value.trim());
  if (!match) return null;
  const paise = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return paise > 0 && paise <= 2_147_483_647 ? paise : null;
}

export function validateCreatePacks(title: string, variants: VariantDraft[]) {
  const errors: Record<string, string> = {};
  const usedSkus = new Set<string>();
  const packs = variants.map((variant, index) => {
    const path = `variants.${index}`;
    const label = variant.label.trim();
    const sku = variant.sku.trim().toUpperCase() || generateSkuFromParts(title, label);
    const salePaise = parseEditorPricePaise(variant.salePriceRupees);
    const mrpPaise = variant.mrpRupees.trim()
      ? parseEditorPricePaise(variant.mrpRupees)
      : salePaise;
    const stock = Number(variant.openingStock);
    if (!label || label.length > 100) errors[`${path}.label`] = 'Enter a pack name (1–100 characters).';
    if (!/^[A-Z0-9._-]{2,80}$/.test(sku)) {
      errors[`${path}.sku`] = 'Use 2–80 letters, numbers, dots, hyphens or underscores in the SKU.';
    } else if (usedSkus.has(sku)) {
      errors[`${path}.sku`] = `Product code "${sku}" is repeated. Enter a unique code for each pack.`;
    }
    usedSkus.add(sku);
    if (salePaise === null) errors[`${path}.sale_price_rupees`] = 'Enter a positive selling price with up to two decimal places.';
    if (variant.mrpRupees.trim() && mrpPaise === null) {
      errors[`${path}.mrp_rupees`] = 'Enter a valid MRP with up to two decimal places, or leave it blank.';
    } else if (salePaise !== null && mrpPaise !== null && mrpPaise < salePaise) {
      errors[`${path}.mrp_rupees`] = 'MRP cannot be lower than the selling price.';
    }
    if (!Number.isInteger(stock) || stock < 0 || stock > 100_000) {
      errors[`${path}.opening_stock`] = 'Enter a whole starting quantity from 0 to 100,000.';
    }
    return { sku, salePaise, mrpPaise, stock };
  });
  return { errors, packs };
}

export function createSectionForField(path: string, hasVariations: boolean): EditorSectionId {
  const [, index, field] = /^variants\.(\d+)\.(.+)$/.exec(path) ?? [];
  if (field) {
    if (field === 'sku' || field === 'opening_stock') {
      return hasVariations ? 'variations' : 'inventory';
    }
    if (['label', 'sale_price_rupees', 'mrp_rupees'].includes(field)) {
      return hasVariations ? 'variations' : 'price';
    }
    if (['hsn_code', 'gst_rate_bps'].includes(field)) return 'price';
    if (['batch_code', 'harvest_date', 'expiry_date'].includes(field)) return 'inventory';
    if (field === 'image_url') return 'media';
    return index === '0' || !hasVariations ? 'shipping' : 'variations';
  }
  if (['ingredients', 'village_origin', 'state_origin', 'shelf_life_days', 'storage_instructions'].includes(path)) {
    return 'details';
  }
  if (path === 'slug') return 'seo';
  if (path.startsWith('image_urls')) return 'media';
  if (path === 'min_shippable_days' || path.startsWith('restricted_country_codes')) return 'advanced';
  if (['is_export_eligible', 'export_hs_code', 'min_shippable_days_intl'].includes(path)) return 'shipping';
  return 'general';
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
