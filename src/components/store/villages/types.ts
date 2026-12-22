export interface VillageProductPreview {
  id: string;
  slug: string;
  title: string;
  categoryName: string;
  categorySlug: string;
  imageUrl: string | null;
  minPricePaise: number | null;
  villageOrigin: string;
}

export interface VerifiedVillagePartner {
  id: string;
  slug: string;
  businessName: string;
  village: string;
  district: string;
  state: string;
  stateCode: string;
  originStory: string | null;
  heroImageUrl: string | null;
  products: VillageProductPreview[];
}

export interface StoryCategoryLink {
  slug: string;
  name: string;
}
