export interface StorefrontBatch {
  id: string;
  batchCode: string;
  harvestDate: string;
  packedDate: string | null;
  expiryDate: string;
  labReportUrl: string | null;
  available: number;
  status: 'ACTIVE' | 'DEPLETED' | 'EXPIRED' | 'RECALLED';
}

export interface StorefrontVariant {
  id: string;
  sku: string;
  label: string;
  packagingType: 'GLASS_JAR' | 'PET_EXPORT' | 'TIN' | 'POUCH' | 'BOX';
  imageUrl: string | null;
  isTrialSize: boolean;
  mrpPaise: number;
  salePricePaise: number;
  hsnCode: string;
  gstRateBps: number;
  netWeightGrams: number;
  grossWeightGrams: number;
  shippingProfileCode: 'PAN_INDIA_DRY' | 'GLASS_FRAGILE' | 'LOCAL_FRESH';
  isMadeToOrder?: boolean;
  madeToOrderAvailable?: number;
  madeToOrderDispatchDays?: number;
  batches: StorefrontBatch[];
}

export interface ProductJourneyStepOverride {
  label?: string;
  title?: string;
  narrative?: string;
  whyItMatters?: string;
  imageUrl?: string;
  caption?: string;
}

export interface StorefrontProduct {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  descriptionMd: string;
  ingredients: string;
  shelfLifeDays: number;
  minShippableDays: number;
  minShippableDaysIntl: number;
  isExportEligible: boolean;
  restrictedCountryCodes: string[];
  exportHsCode: string | null;
  storageInstructions: string;
  villageOrigin: string;
  stateOrigin: string;
  fssaiLicenseNo: string | null;
  imageUrls: string[];
  journeySteps?: ProductJourneyStepOverride[] | null;
  isSeasonal: boolean;
  seasonLabel: string | null;
  seasonStartsOn: string | null;
  seasonEndsOn: string | null;
  estimatedDispatchDate: string | null;
  categorySlug: string;
  categoryName: string;
  parentCategorySlug?: string | null;
  parentCategoryName?: string | null;
  vendorId?: string;
  vendorName: string;
  vendorVillageStory: string;
  ratingSummary?: {
    averageRating: number;
    reviewCount: number;
  };
  variants: StorefrontVariant[];
}

export interface StorefrontCategory {
  slug: string;
  name: string;
  description: string;
  banner: string;
}
