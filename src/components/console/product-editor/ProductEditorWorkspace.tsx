'use client';

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Boxes,
  Calendar,
  Check,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  IndianRupee,
  Layers,
  Loader2,
  Package,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Star,
  Trash2,
  Truck,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { StatusBadge } from '@/components/console/ConsolePrimitives';
import { resolveDefaultTimelineStageImages } from '@/components/store/product-soil-timeline';
import { evaluateSeasonalWindow } from '@/lib/catalog/seasonal';
import { getTodayIstIso } from '@/lib/time/ist';
import { MtoWindowQuickControl } from '@/components/console/MtoWindowQuickControl';
import {
  EDITOR_SECTIONS,
  type EditorMediaOption,
  type EditorSectionId,
  type EditorSelectOption,
  type ProductJourneyStepDraft,
  ensureUniqueSku,
  generateSkuFromParts,
  generateVariationCombinations,
  type PackagingType,
  type ProductEditorInitialData,
  slugifyProductName,
  type VariantDraft,
} from './types';

const SECTION_ICONS: Record<EditorSectionId, React.ComponentType<{ className?: string }>> = {
  general: Package,
  details: FileText,
  media: ImageIcon,
  price: IndianRupee,
  variations: Layers,
  inventory: Boxes,
  shipping: Truck,
  seo: Search,
  advanced: Settings2,
};

const GST_PRESETS = [
  { bps: 0, label: '0% — Fresh produce / unbranded farm grain' },
  { bps: 500, label: '5% — Spices, cold-pressed oils, millets, honey' },
  { bps: 1200, label: '12% — Cultured cow ghee, traditional pickles' },
  { bps: 1800, label: '18% — Gift boxes & value-added packs' },
];

const PACKAGING_LABELS: Array<{ value: PackagingType; label: string }> = [
  { value: 'GLASS_JAR', label: 'Glass Jar (India)' },
  { value: 'PET_EXPORT', label: 'Shatterproof PET Jar (Export Friendly)' },
  { value: 'POUCH', label: 'Stand-up Kraft Pouch' },
  { value: 'TIN', label: 'Food-Grade Tin' },
  { value: 'BOX', label: 'Gift Box / Combo Pack' },
];

export interface ProductEditorWorkspaceProps {
  mode: 'create' | 'edit';
  role: 'admin' | 'vendor';
  canPublishDirectly: boolean;
  backHref: string;
  backLabel: string;
  initialData: ProductEditorInitialData;
  categories: EditorSelectOption[];
  vendors: EditorSelectOption[];
  shippingProfiles: EditorSelectOption[];
  mediaLibrary: EditorMediaOption[];
  r2Configured: boolean;
  vendorDisplayName?: string;
}

export function ProductEditorWorkspace({
  mode,
  role,
  canPublishDirectly,
  backHref,
  backLabel,
  initialData,
  categories,
  vendors,
  shippingProfiles,
  mediaLibrary,
  r2Configured,
  vendorDisplayName,
}: ProductEditorWorkspaceProps) {
  const router = useRouter();

  const [activeSection, setActiveSection] = useState<EditorSectionId>('general');
  const [dirty, setDirty] = useState(false);

  // Core Product State (shared across all 9 sections)
  const [title, setTitle] = useState(initialData.title);
  const [slug, setSlug] = useState(initialData.slug);
  const [slugTouched, setSlugTouched] = useState(mode === 'edit' && Boolean(initialData.slug));
  const [subtitle, setSubtitle] = useState(initialData.subtitle);
  const [descriptionMd, setDescriptionMd] = useState(initialData.descriptionMd);
  const [ingredients, setIngredients] = useState(initialData.ingredients);
  const [categoryId, setCategoryId] = useState(initialData.categoryId || categories[0]?.id || '');
  const [vendorId, setVendorId] = useState(initialData.vendorId || vendors[0]?.id || '');
  const [villageOrigin, setVillageOrigin] = useState(initialData.villageOrigin);
  const [stateOrigin, setStateOrigin] = useState(initialData.stateOrigin);
  const [storageInstructions, setStorageInstructions] = useState(initialData.storageInstructions);
  const [shelfLifeDays, setShelfLifeDays] = useState(String(initialData.shelfLifeDays));
  const [minShippableDays, setMinShippableDays] = useState(String(initialData.minShippableDays));
  const [minShippableDaysIntl, setMinShippableDaysIntl] = useState(
    String(initialData.minShippableDaysIntl),
  );
  const [isExportEligible, setIsExportEligible] = useState(initialData.isExportEligible);
  const [exportHsCode, setExportHsCode] = useState(initialData.exportHsCode);
  const [restrictedCountriesText, setRestrictedCountriesText] = useState(
    initialData.restrictedCountryCodes.join(', '),
  );
  const [isSeasonal, setIsSeasonal] = useState(Boolean(initialData.isSeasonal));
  const [seasonLabel, setSeasonLabel] = useState(initialData.seasonLabel ?? '');
  const [seasonStartsOn, setSeasonStartsOn] = useState(initialData.seasonStartsOn ?? '');
  const [seasonEndsOn, setSeasonEndsOn] = useState(initialData.seasonEndsOn ?? '');
  const [estimatedDispatchDate, setEstimatedDispatchDate] = useState(
    initialData.estimatedDispatchDate ?? '',
  );
  const [approvalStatus, setApprovalStatus] = useState(initialData.approvalStatus);

  // Photos & Videos State
  const [images, setImages] = useState<string[]>(initialData.imageUrls);
  const [availableMedia, setAvailableMedia] = useState<EditorMediaOption[]>(mediaLibrary);
  const [mediaSearch, setMediaSearch] = useState('');
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [customImageUrl, setCustomImageUrl] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [journeySteps, setJourneySteps] = useState<ProductJourneyStepDraft[]>(() =>
    [0, 1, 2, 3].map((idx) => ({
      label: initialData.journeySteps?.[idx]?.label ?? '',
      title: initialData.journeySteps?.[idx]?.title ?? '',
      narrative: initialData.journeySteps?.[idx]?.narrative ?? '',
      whyItMatters: initialData.journeySteps?.[idx]?.whyItMatters ?? '',
      imageUrl: initialData.journeySteps?.[idx]?.imageUrl ?? '',
      caption: initialData.journeySteps?.[idx]?.caption ?? '',
    })),
  );
  const [pickingStageIndex, setPickingStageIndex] = useState<number | null>(null);
  const [uploadingStageIndex, setUploadingStageIndex] = useState<number | null>(null);

  function updateJourneyStep(idx: number, patch: Partial<ProductJourneyStepDraft>) {
    setJourneySteps((prev) =>
      prev.map((step, i) => (i === idx ? { ...step, ...patch } : step)),
    );
    markDirty();
  }

  // Smart Variations State
  const [hasVariations, setHasVariations] = useState(initialData.variants.length > 1);
  const [trackStock, setTrackStock] = useState(true);
  const [variants, setVariants] = useState<VariantDraft[]>(initialData.variants);
  const [optionGroups, setOptionGroups] = useState<Array<{ name: string; rawValues: string }>>([
    { name: 'Pack Size', rawValues: '250g, 500g, 1kg' },
  ]);

  // Save / Validation Feedback
  const [savingIntent, setSavingIntent] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const activeVariantEntries = variants
    .map((variant, index) => ({ variant, index }))
    .filter(({ variant }) => variant.isActive);
  const archivedVariantEntries = variants
    .map((variant, index) => ({ variant, index }))
    .filter(({ variant }) => !variant.isActive);
  const primaryVariantIndex = activeVariantEntries[0]?.index ?? 0;
  const primaryVariant = variants[primaryVariantIndex]!;

  // Warn user before accidentally closing tab with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  function markDirty() {
    if (!dirty) setDirty(true);
    if (successBanner) setSuccessBanner(null);
  }

  const skuOriginHint =
    villageOrigin.trim() ||
    vendors.find((v) => v.id === vendorId)?.name ||
    vendorDisplayName ||
    '';

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle);
    markDirty();
    if (!slugTouched) {
      setSlug(slugifyProductName(nextTitle));
    }
    if (mode === 'create' && !hasVariations && variants[0] && !variants[0].sku) {
      updatePrimaryVariant({
        sku: generateSkuFromParts(nextTitle, variants[0].label, skuOriginHint),
      });
    }
  }

  function updateVariant(index: number, patch: Partial<VariantDraft>) {
    markDirty();
    setVariants((prev) => prev.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  }

  function updatePrimaryVariant(patch: Partial<VariantDraft>) {
    updateVariant(primaryVariantIndex, patch);
  }

  function setMadeToOrderForProduct(enabled: boolean) {
    markDirty();
    setVariants((prev) =>
      prev.map((variant) => ({
        ...variant,
        isMadeToOrder: enabled,
        openingStock: enabled ? '0' : variant.openingStock,
        harvestWindowCapacity: enabled
          ? variant.harvestWindowCapacity === '0' ? '10' : variant.harvestWindowCapacity
          : '0',
      })),
    );
  }

  function updateMadeToOrderProductSettings(patch: {
    madeToOrderDispatchDays?: string;
    harvestWindowCapacity?: string;
  }) {
    markDirty();
    setVariants((prev) => prev.map((variant) => ({ ...variant, ...patch })));
  }

  function addBlankVariation() {
    markDirty();
    const base = primaryVariant;
    const takenSkus = new Set(variants.map((v) => v.sku.trim().toUpperCase()).filter(Boolean));
    const nextNum = variants.length + 1;
    const uniqueSku = ensureUniqueSku(
      generateSkuFromParts(title || 'ITEM', `P${nextNum}`, skuOriginHint),
      takenSkus,
    );
    setHasVariations(true);
    setVariants((prev) => [
      ...prev,
      {
        ...base,
        id: undefined,
        isActive: true,
        label: `Pack ${activeVariantEntries.length + 1}`,
        sku: uniqueSku,
        isMadeToOrder: base.isMadeToOrder,
        madeToOrderDispatchDays: base.madeToOrderDispatchDays,
        harvestWindowCapacity: base.isMadeToOrder ? '10' : '0',
        openingStock: '20',
        batchCode: '',
      },
    ]);
  }

  function removeVariation(index: number) {
    const target = variants[index];
    if (!target) return;
    if (target.isActive && activeVariantEntries.length <= 1) return;
    markDirty();
    if (!target.id) {
      setVariants((prev) => prev.filter((_, i) => i !== index));
    } else {
      setVariants((prev) =>
        prev.map((v, i) => (i === index ? { ...v, isActive: false } : v)),
      );
    }
  }

  function restoreVariation(index: number) {
    markDirty();
    setVariants((prev) => prev.map((v, i) => (i === index ? { ...v, isActive: true } : v)));
  }

  function handleGenerateCombinations() {
    const combos = generateVariationCombinations(
      optionGroups.map((g) => ({ name: g.name, values: g.rawValues.split(',') })),
    );
    if (combos.length === 0) return;
    markDirty();
    const base = primaryVariant;
    const existingByLabel = new Map(variants.map((v) => [v.label.toLowerCase(), v]));
    const existingBySku = new Map(variants.map((v) => [v.sku.trim().toUpperCase(), v]));
    const matchedIds = new Set<string>();
    const takenSkus = new Set(variants.map((v) => v.sku.trim().toUpperCase()).filter(Boolean));
    const generatedVariants: VariantDraft[] = combos.map((combo) => {
      const generatedSku = generateSkuFromParts(title || 'ITEM', combo, skuOriginHint);
      const found =
        existingByLabel.get(combo.toLowerCase()) ??
        existingBySku.get(generatedSku.toUpperCase());
      if (found) {
        if (found.id) matchedIds.add(found.id);
        return { ...found, label: combo, isActive: true };
      }
      const uniqueSku = ensureUniqueSku(generatedSku, takenSkus);
      takenSkus.add(uniqueSku);
      return {
        ...base,
        id: undefined,
        isActive: true,
        label: combo,
        sku: uniqueSku,
        isMadeToOrder: base.isMadeToOrder,
        madeToOrderDispatchDays: base.madeToOrderDispatchDays,
        harvestWindowCapacity: base.isMadeToOrder ? '10' : '0',
        openingStock: base.openingStock || '20',
        batchCode: '',
      };
    });
    const unmatchedSavedArchived: VariantDraft[] = variants
      .filter((v) => v.id && !matchedIds.has(v.id))
      .map((v) => ({ ...v, isActive: false }));
    setHasVariations(true);
    setVariants([...generatedVariants, ...unmatchedSavedArchived]);
  }

  // Media gallery helpers
  function addImageUrl(url: string) {
    const clean = url.trim();
    if (!clean || images.includes(clean)) return;
    markDirty();
    setImages((prev) => [...prev, clean]);
  }

  function removeImageUrl(url: string) {
    markDirty();
    setImages((prev) => prev.filter((u) => u !== url));
  }

  function makeMainImage(idx: number) {
    if (idx === 0) return;
    markDirty();
    setImages((prev) => {
      const next = [...prev];
      const [chosen] = next.splice(idx, 1);
      if (!chosen) return prev;
      return [chosen, ...next];
    });
  }

  function moveImage(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= images.length) return;
    markDirty();
    setImages((prev) => {
      const next = [...prev];
      const tmp = next[idx]!;
      next[idx] = next[target]!;
      next[target] = tmp;
      return next;
    });
  }

  async function uploadSingleProductPhoto(file: File, assetAction: string): Promise<{
    url?: string;
    filename?: string;
    status?: string;
    error?: string;
  }> {
    const productSlugHint = (slug.trim() || slugifyProductName(title)).trim() || undefined;
    const presignRes = await fetch('/api/uploads/presign', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        purpose: 'product_photo',
        content_type: file.type || 'image/webp',
        content_length: file.size,
        product_slug: productSlugHint,
        asset_action: assetAction,
        original_filename: file.name,
      }),
    });
    const presign = (await presignRes.json().catch(() => ({}))) as {
      upload_id?: string;
      upload_url?: string;
      public_url?: string;
      error?: string;
    };
    if (!presignRes.ok || !presign.upload_url || !presign.upload_id) {
      return {
        error:
          presign.error ??
          'Direct upload requires Cloudflare R2 keys — you can pick from the Media Library below.',
      };
    }
    const putRes = await fetch(presign.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': file.type || 'image/webp' },
      body: file,
    });
    if (!putRes.ok) {
      return { error: `Upload failed (${putRes.status}).` };
    }
    const verifyRes = await fetch('/api/uploads/verify', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        upload_id: presign.upload_id,
        promote_to_public: canPublishDirectly,
      }),
    });
    const verified = (await verifyRes.json().catch(() => ({}))) as {
      public_key?: string;
      public_url?: string;
      status?: string;
      error?: string;
    };
    if (!verifyRes.ok) {
      return { error: verified.error ?? 'Image safety check failed.' };
    }
    const url = verified.public_url ?? presign.public_url;
    const filename =
      verified.public_key?.split('/').pop() ??
      url?.split('/').pop() ??
      file.name;
    return { url, filename, status: verified.status };
  }

  async function handleDirectPhotoUpload(files: FileList | File[]) {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploadingMedia(true);
    setUploadNotice(null);

    let uploadedCount = 0;
    let nextSlot = images.length;
    let lastError: string | null = null;

    for (const file of list) {
      try {
        const slotNumber = nextSlot + 1;
        const assetAction = slotNumber === 1 ? 'hero-1' : `photo-${slotNumber}`;
        const result = await uploadSingleProductPhoto(file, assetAction);
        if (result.error) {
          lastError = result.error;
          continue;
        }
        if (result.url) {
          addImageUrl(result.url);
          setAvailableMedia((prev) => [
            { url: result.url!, filename: result.filename ?? file.name },
            ...prev.filter((m) => m.url !== result.url),
          ]);
          nextSlot++;
          uploadedCount++;
        } else if (result.status === 'VERIFIED') {
          nextSlot++;
          uploadedCount++;
        }
      } catch {
        lastError = 'Network error while uploading image.';
      }
    }

    setUploadingMedia(false);
    if (uploadedCount > 0) {
      setUploadNotice(`Added ${uploadedCount} photo${uploadedCount === 1 ? '' : 's'} to your gallery.`);
    } else if (lastError) {
      setUploadNotice(lastError);
    }
  }

  async function handleStagePhotoUpload(stageIdx: number, files: FileList | File[]) {
    const file = Array.from(files)[0];
    if (!file) return;
    setUploadingStageIndex(stageIdx);
    setUploadNotice(null);
    try {
      const result = await uploadSingleProductPhoto(file, `timeline-${stageIdx + 1}`);
      if (result.error) {
        setUploadNotice(result.error);
      } else if (result.url) {
        updateJourneyStep(stageIdx, { imageUrl: result.url });
        setAvailableMedia((prev) => [
          { url: result.url!, filename: result.filename ?? file.name },
          ...prev.filter((m) => m.url !== result.url),
        ]);
        setPickingStageIndex(null);
        setUploadNotice(`Uploaded Stage 0${stageIdx + 1} timeline photo (${result.filename ?? file.name}).`);
      }
    } catch {
      setUploadNotice('Network error while uploading timeline photo.');
    } finally {
      setUploadingStageIndex(null);
    }
  }

  // Computed pricing savings preview for the primary variant
  const primarySaleNum = Number(primaryVariant.salePriceRupees) || 0;
  const primaryMrpNum = Number(primaryVariant.mrpRupees) || 0;
  const savingsRupees = Math.max(0, primaryMrpNum - primarySaleNum);
  const savingsPct =
    primaryMrpNum > 0 && savingsRupees > 0 ? Math.round((savingsRupees / primaryMrpNum) * 100) : 0;

  // Section completion indicators for the Left Sidebar
  const sectionCompletion = useMemo<Record<EditorSectionId, 'done' | 'todo' | 'optional'>>(() => {
    const generalDone =
      title.trim().length >= 3 && descriptionMd.trim().length >= 10 && Boolean(categoryId);
    const detailsDone =
      ingredients.trim().length >= 2 && villageOrigin.trim().length >= 2 && stateOrigin.trim().length >= 2;
    const mediaDone = images.length > 0;
    const priceDone = variants.every(
      (v) =>
        Number(v.salePriceRupees) > 0 &&
        Number(v.mrpRupees) >= Number(v.salePriceRupees) &&
        v.hsnCode.trim().length >= 4,
    );
    const inventoryDone = variants.every((v) => v.sku.trim().length >= 2);
    const shippingDone = variants.every(
      (v) => Number(v.netWeightGrams) >= 10 && Number(v.grossWeightGrams) >= 10 && Boolean(v.shippingProfileId),
    );

    return {
      general: generalDone ? 'done' : 'todo',
      details: detailsDone ? 'done' : 'todo',
      media: mediaDone ? 'done' : 'todo',
      price: priceDone ? 'done' : 'todo',
      variations: hasVariations ? 'done' : 'optional',
      inventory: inventoryDone ? 'done' : 'todo',
      shipping: shippingDone ? 'done' : 'todo',
      seo: slug.trim().length >= 2 ? 'done' : 'optional',
      advanced: 'optional',
    };
  }, [
    title,
    descriptionMd,
    categoryId,
    ingredients,
    villageOrigin,
    stateOrigin,
    images.length,
    variants,
    hasVariations,
    slug,
  ]);

  const readinessChecklist = [
    { label: 'Product name & story', done: title.trim().length >= 3 && descriptionMd.trim().length >= 10, section: 'general' as EditorSectionId },
    { label: 'Category & origin', done: Boolean(categoryId) && ingredients.trim().length >= 2, section: 'details' as EditorSectionId },
    { label: 'Main product photo', done: images.length > 0, section: 'media' as EditorSectionId },
    { label: 'Selling price & MRP', done: sectionCompletion.price === 'done', section: 'price' as EditorSectionId },
    { label: 'Product code (SKU)', done: sectionCompletion.inventory === 'done', section: 'inventory' as EditorSectionId },
  ];
  const readyCount = readinessChecklist.filter((c) => c.done).length;

  function findSectionForField(fieldPath: string): EditorSectionId {
    if (fieldPath.startsWith('title') || fieldPath.startsWith('description') || fieldPath.startsWith('category')) {
      return 'general';
    }
    if (fieldPath.startsWith('ingredients') || fieldPath.startsWith('village') || fieldPath.startsWith('state')) {
      return 'details';
    }
    if (fieldPath.includes('price') || fieldPath.includes('mrp') || fieldPath.includes('hsn') || fieldPath.includes('gst')) {
      return hasVariations ? 'variations' : 'price';
    }
    if (fieldPath.includes('sku') || fieldPath.includes('stock') || fieldPath.includes('batch') || fieldPath.includes('season')) {
      return fieldPath.includes('season') ? 'inventory' : hasVariations ? 'variations' : 'inventory';
    }
    if (fieldPath.includes('weight') || fieldPath.includes('shipping') || fieldPath.includes('export')) {
      return 'shipping';
    }
    if (fieldPath.includes('slug')) return 'seo';
    return 'general';
  }

  async function submitProduct(
    intent: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'ARCHIVED',
  ) {
    setErrorBanner(null);
    setSuccessBanner(null);
    setFieldErrors({});

    // Friendly client-side pre-check so the user gets immediate, clear guidance
    const localErrs: Record<string, string> = {};
    if (title.trim().length < 3) localErrs.title = 'Enter a product name (at least 3 letters).';
    if (descriptionMd.trim().length < 10)
      localErrs.description_md = 'Write at least one short sentence describing this product.';
    if (!categoryId) localErrs.category_id = 'Choose a product category.';
    if (ingredients.trim().length < 2)
      localErrs.ingredients = 'List the main ingredients (e.g. 100% Pure Cultured Cow Milk Fat).';
    if (primarySaleNum <= 0)
      localErrs['variants.0.sale_price_rupees'] = 'Enter a selling price greater than ₹0.';
    if (primaryMrpNum < primarySaleNum)
      localErrs['variants.0.sale_price_rupees'] =
        'Selling price cannot be higher than the Original Price (MRP).';
    if (!primaryVariant.sku.trim())
      localErrs['variants.0.sku'] = 'Enter a short product code (or click Auto-Generate).';
    if (isSeasonal) {
      if (!seasonStartsOn.trim()) {
        localErrs.season_starts_on = 'Choose the date when seasonal ordering opens.';
      }
      if (!seasonEndsOn.trim()) {
        localErrs.season_ends_on = 'Choose the date when seasonal ordering closes.';
      } else if (seasonStartsOn.trim() && seasonEndsOn.trim() < seasonStartsOn.trim()) {
        localErrs.season_ends_on = 'Season end date must be on or after the start date.';
      }
    }

    if (Object.keys(localErrs).length > 0) {
      setFieldErrors(localErrs);
      const firstKey = Object.keys(localErrs)[0]!;
      setErrorBanner(localErrs[firstKey]!);
      setActiveSection(findSectionForField(firstKey));
      return;
    }

    setSavingIntent(intent);
    try {
      const restrictedCodes = restrictedCountriesText
        .split(/[,\s]+/)
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c.length === 2);

      const payload = {
        title: title.trim(),
        slug: slug.trim() || slugifyProductName(title),
        subtitle: subtitle.trim(),
        description_md: descriptionMd.trim(),
        ingredients: ingredients.trim(),
        category_id: categoryId,
        vendor_id: role === 'admin' ? vendorId : undefined,
        village_origin: villageOrigin.trim(),
        state_origin: stateOrigin.trim(),
        storage_instructions: storageInstructions.trim(),
        shelf_life_days: Math.max(7, Number(shelfLifeDays) || 180),
        min_shippable_days: Math.max(1, Number(minShippableDays) || 15),
        min_shippable_days_intl: Math.max(15, Number(minShippableDaysIntl) || 75),
        is_export_eligible: isExportEligible,
        export_hs_code: exportHsCode.trim(),
        restricted_country_codes: restrictedCodes,
        image_urls: images,
        journey_steps: journeySteps,
        is_seasonal: isSeasonal,
        season_label: isSeasonal ? seasonLabel.trim() || null : null,
        season_starts_on: isSeasonal ? seasonStartsOn.trim() || null : null,
        season_ends_on: isSeasonal ? seasonEndsOn.trim() || null : null,
        estimated_dispatch_date: isSeasonal ? estimatedDispatchDate.trim() || null : null,
        intent,
        variants: variants.map((v) => ({
          id: v.id,
          label: v.label.trim() || 'Standard Pack',
          sku: v.sku.trim().toUpperCase(),
          packaging_type: v.packagingType,
          image_url: v.imageUrl.trim() || images[0] || null,
          is_trial_size: v.isTrialSize,
          mrp_rupees: Number(v.mrpRupees) || Number(v.salePriceRupees) || 1,
          sale_price_rupees: Number(v.salePriceRupees) || 1,
          hsn_code: v.hsnCode.trim() || '0910',
          gst_rate_bps: v.gstRateBps,
          net_weight_grams: Math.max(10, Number(v.netWeightGrams) || 500),
          gross_weight_grams: Math.max(10, Number(v.grossWeightGrams) || 600),
          length_cm: Math.max(2, Number(v.lengthCm) || 12),
          width_cm: Math.max(2, Number(v.widthCm) || 12),
          height_cm: Math.max(2, Number(v.heightCm) || 16),
          shipping_profile_id: v.shippingProfileId || shippingProfiles[0]?.id,
          is_active: v.isActive,
          is_made_to_order: v.isMadeToOrder,
          made_to_order_dispatch_days: Math.max(1, Number(v.madeToOrderDispatchDays) || 1),
          harvest_window_capacity: Math.max(0, Number(v.harvestWindowCapacity) || 0),
          opening_stock: v.isMadeToOrder ? 0 : trackStock ? Math.max(0, Number(v.openingStock) || 0) : 0,
          batch_code: v.batchCode.trim() || undefined,
          harvest_date: v.harvestDate || undefined,
          expiry_date: v.expiryDate || undefined,
        })),
      };

      const endpoint =
        mode === 'edit' && initialData.id
          ? `/api/console/products/${initialData.id}`
          : '/api/console/products';

      const res = await fetch(endpoint, {
        method: mode === 'edit' ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        fieldErrors?: Record<string, string>;
        product?: {
          id: string;
          slug: string;
          approvalStatus: ProductEditorInitialData['approvalStatus'];
          variants?: Array<{ id: string; sku: string }>;
        };
      };

      if (!res.ok || !json.ok || !json.product) {
        setErrorBanner(json.error ?? 'Could not save product. Please check your entries.');
        if (json.fieldErrors) {
          setFieldErrors(json.fieldErrors);
          const firstField = Object.keys(json.fieldErrors)[0];
          if (firstField) setActiveSection(findSectionForField(firstField));
        }
        return;
      }

      setDirty(false);
      setApprovalStatus(json.product.approvalStatus);

      // Hydrate newly created variant DB IDs and reset one-shot harvest capacity inputs
      // so consecutive saves update in-place without duplicating SKUs or re-adding capacity.
      const idBySku = new Map(
        (json.product.variants ?? []).map((sv) => [sv.sku.trim().toUpperCase(), sv.id]),
      );
      setVariants((prev) =>
        prev.map((v) => {
          const assignedId = v.id ?? idBySku.get(v.sku.trim().toUpperCase());
          return {
            ...v,
            ...(assignedId ? { id: assignedId } : {}),
            harvestWindowCapacity: '0',
          };
        }),
      );

      if (mode === 'create') {
        const target =
          role === 'admin'
            ? `/admin/products/${json.product.id}`
            : `/vendor/products/${json.product.id}/edit`;
        router.push(target);
        router.refresh();
      } else {
        setSuccessBanner(
          intent === 'APPROVED'
            ? 'Product updated and published live on the storefront!'
            : intent === 'PENDING_REVIEW'
              ? 'Submitted for review! Our team will check and publish it shortly.'
              : 'Changes saved cleanly.',
        );
        router.refresh();
      }
    } catch {
      setErrorBanner('Network error while saving. Your entries are safe — please try again.');
    } finally {
      setSavingIntent(null);
    }
  }

  const activeIndex = EDITOR_SECTIONS.findIndex((s) => s.id === activeSection);
  const prevSection = activeIndex > 0 ? EDITOR_SECTIONS[activeIndex - 1] : null;
  const nextSection =
    activeIndex < EDITOR_SECTIONS.length - 1 ? EDITOR_SECTIONS[activeIndex + 1] : null;

  const filteredLibrary = availableMedia.filter(
    (m) =>
      !mediaSearch.trim() ||
      m.filename.toLowerCase().includes(mediaSearch.toLowerCase()) ||
      m.url.toLowerCase().includes(mediaSearch.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      {/* Top Page Title Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-frf-forest/10 pb-3">
        <div className="min-w-0">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1 text-xs font-semibold text-frf-terracotta hover:underline"
          >
            ← {backLabel}
          </Link>
          <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <h1 className="font-heading text-xl font-bold text-frf-forest sm:text-2xl">
              {mode === 'create' ? 'Add New Product' : title || 'Edit Product'}
            </h1>
            <StatusBadge status={approvalStatus} />
            {dirty && (
              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                Unsaved changes
              </span>
            )}
          </div>
        </div>
        {mode === 'edit' && slug && (
          <Link
            href={`/products/${slug}`}
            target="_blank"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
          >
            Preview Product Page
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {/* Inline Feedback Banners */}
      {errorBanner && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
          <span>{errorBanner}</span>
        </div>
      )}
      {successBanner && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>{successBanner}</span>
        </div>
      )}

      {/* Mobile Section Strip (< lg) */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
        {EDITOR_SECTIONS.map((sec) => {
          const isCurrent = sec.id === activeSection;
          const state = sectionCompletion[sec.id];
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSection(sec.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                isCurrent
                  ? 'bg-frf-forest text-frf-cream'
                  : 'border border-frf-forest/15 bg-white text-frf-forest'
              }`}
            >
              {state === 'done' && (
                <Check className={`h-3.5 w-3.5 ${isCurrent ? 'text-frf-ochre' : 'text-emerald-700'}`} />
              )}
              {sec.label}
            </button>
          );
        })}
      </div>

      {/* THREE-COLUMN WORDPRESS-INSPIRED LAYOUT */}
      <div className="grid items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)_280px]">
        {/* COLUMN 1 — Persistent Left Section Navigation */}
        <aside className="hidden lg:sticky lg:top-16 lg:block">
          <div className="overflow-hidden rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
            <div className="border-b border-frf-forest/10 bg-frf-cream/45 px-3.5 py-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-frf-forest/65">
                Product Sections
              </p>
            </div>
            <nav aria-label="Product editor sections" className="divide-y divide-frf-forest/6 p-1.5">
              {EDITOR_SECTIONS.map((sec) => {
                const Icon = SECTION_ICONS[sec.id];
                const isCurrent = sec.id === activeSection;
                const state = sectionCompletion[sec.id];
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setActiveSection(sec.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2.5 text-left transition ${
                      isCurrent
                        ? 'bg-frf-forest text-frf-cream shadow-2xs'
                        : 'text-frf-forest/85 hover:bg-frf-cream/65'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isCurrent ? 'text-frf-ochre' : 'text-frf-forest/55'
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold">{sec.label}</span>
                        <span
                          className={`block truncate text-[10px] ${
                            isCurrent ? 'text-frf-cream/70' : 'text-frf-forest/50'
                          }`}
                        >
                          {sec.shortHint}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0">
                      {state === 'done' ? (
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded-full ${
                            isCurrent ? 'bg-frf-ochre text-frf-forest' : 'bg-emerald-100 text-emerald-700'
                          }`}
                          title="Section complete"
                        >
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      ) : state === 'todo' ? (
                        <span
                          className={`block h-2 w-2 rounded-full ${
                            isCurrent ? 'bg-frf-ochre' : 'bg-amber-400'
                          }`}
                          title="Required fields needed"
                        />
                      ) : (
                        <span className="text-[9px] uppercase opacity-50">Opt</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* COLUMN 2 — Spacious Central Editing Workspace */}
        <section className="min-w-0 rounded-xl border border-frf-forest/12 bg-white shadow-2xs">
          {/* Section 1: General */}
          {activeSection === 'general' && (
            <div className="space-y-5 p-5 sm:p-6">
              <div>
                <h2 className="font-heading text-lg font-bold text-frf-forest">General</h2>
                <p className="mt-0.5 text-xs text-frf-forest/65">
                  Start with your product&apos;s name and story. Use the simple everyday words a
                  shopper would search for.
                </p>
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <label className="mb-1 flex items-center justify-between font-semibold text-frf-forest">
                    <span>Product Name *</span>
                    <span className="font-normal text-frf-forest/50">Required</span>
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    placeholder="e.g. Bilona Cultured Cow Ghee"
                    className={`h-11 w-full rounded-lg border px-3 text-sm ${
                      fieldErrors.title ? 'border-rose-500 bg-rose-50/40' : 'border-frf-forest/20'
                    }`}
                  />
                  {fieldErrors.title ? (
                    <p className="mt-1 text-rose-700">{fieldErrors.title}</p>
                  ) : (
                    <p className="mt-1 text-frf-forest/55">
                      This is the main title customers see on the shop page and order receipt.
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 flex items-center justify-between font-semibold text-frf-forest">
                    <span>Short Description</span>
                    <span className="font-normal text-frf-forest/50">Optional</span>
                  </label>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => {
                      setSubtitle(e.target.value);
                      markDirty();
                    }}
                    placeholder="e.g. Hand-churned from curd of free-grazing village cows"
                    className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
                  />
                  <p className="mt-1 text-frf-forest/55">
                    A quick one-line highlight shown right under the title.
                  </p>
                </div>

                <div>
                  <label className="mb-1 flex items-center justify-between font-semibold text-frf-forest">
                    <span>Full Product Description *</span>
                    <span className="font-normal text-frf-forest/50">Required</span>
                  </label>
                  <textarea
                    rows={5}
                    value={descriptionMd}
                    onChange={(e) => {
                      setDescriptionMd(e.target.value);
                      markDirty();
                    }}
                    placeholder="Tell customers how it is made, how it tastes, and how to enjoy it in their kitchen..."
                    className={`w-full rounded-lg border p-3 text-sm leading-relaxed ${
                      fieldErrors.description_md
                        ? 'border-rose-500 bg-rose-50/40'
                        : 'border-frf-forest/20'
                    }`}
                  />
                  {fieldErrors.description_md && (
                    <p className="mt-1 text-rose-700">{fieldErrors.description_md}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">Product Type</label>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => {
                        setHasVariations(false);
                        if (variants.length > 1) setVariants([variants[0]!]);
                        markDirty();
                      }}
                      className={`rounded-lg border px-3.5 py-2.5 text-left transition ${
                        !hasVariations
                          ? 'border-frf-forest bg-frf-forest/8 font-semibold text-frf-forest'
                          : 'border-frf-forest/15 text-frf-forest/70 hover:bg-frf-cream/50'
                      }`}
                    >
                      <span className="block text-xs">Simple Product</span>
                      <span className="block text-[10px] font-normal opacity-75">
                        Single pack size (e.g. one 500 ml jar)
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHasVariations(true);
                        markDirty();
                      }}
                      className={`rounded-lg border px-3.5 py-2.5 text-left transition ${
                        hasVariations
                          ? 'border-frf-forest bg-frf-forest/8 font-semibold text-frf-forest'
                          : 'border-frf-forest/15 text-frf-forest/70 hover:bg-frf-cream/50'
                      }`}
                    >
                      <span className="block text-xs">Multiple Options</span>
                      <span className="block text-[10px] font-normal opacity-75">
                        Multiple sizes, weights, or pack types
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Section 2: Product Details */}
          {activeSection === 'details' && (
            <div className="space-y-5 p-5 sm:p-6">
              <div>
                <h2 className="font-heading text-lg font-bold text-frf-forest">Product Details</h2>
                <p className="mt-0.5 text-xs text-frf-forest/65">
                  Share honest food details — ingredients, where it was harvested, and how to store
                  it at home.
                </p>
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <label className="mb-1 flex items-center justify-between font-semibold text-frf-forest">
                    <span>Ingredients / What&apos;s Inside *</span>
                    <span className="font-normal text-frf-forest/50">Required</span>
                  </label>
                  <input
                    type="text"
                    value={ingredients}
                    onChange={(e) => {
                      setIngredients(e.target.value);
                      markDirty();
                    }}
                    placeholder="e.g. 100% pure cultured cow milk fat. No preservatives or colors."
                    className={`h-10 w-full rounded-lg border px-3 ${
                      fieldErrors.ingredients
                        ? 'border-rose-500 bg-rose-50/40'
                        : 'border-frf-forest/20'
                    }`}
                  />
                  {fieldErrors.ingredients && (
                    <p className="mt-1 text-rose-700">{fieldErrors.ingredients}</p>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold text-frf-forest">
                      Village / Town Origin *
                    </label>
                    <input
                      type="text"
                      disabled={role === 'vendor'}
                      value={villageOrigin}
                      onChange={(e) => {
                        setVillageOrigin(e.target.value);
                        markDirty();
                      }}
                      placeholder="e.g. Tenali Village"
                      className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 disabled:bg-frf-cream/50"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-frf-forest">State Origin *</label>
                    <input
                      type="text"
                      disabled={role === 'vendor'}
                      value={stateOrigin}
                      onChange={(e) => {
                        setStateOrigin(e.target.value);
                        markDirty();
                      }}
                      placeholder="e.g. Andhra Pradesh"
                      className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 disabled:bg-frf-cream/50"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold text-frf-forest">
                      Shelf Life (in days)
                    </label>
                    <input
                      type="number"
                      min={7}
                      max={1095}
                      value={shelfLifeDays}
                      onChange={(e) => {
                        setShelfLifeDays(e.target.value);
                        markDirty();
                      }}
                      className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
                    />
                    <p className="mt-1 text-frf-forest/55">
                      Example: 180 days (6 months) or 270 days (9 months).
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 flex items-center justify-between font-semibold text-frf-forest">
                      <span>Storage Tips</span>
                      <span className="font-normal text-frf-forest/50">Optional</span>
                    </label>
                    <input
                      type="text"
                      value={storageInstructions}
                      onChange={(e) => {
                        setStorageInstructions(e.target.value);
                        markDirty();
                      }}
                      placeholder="e.g. Keep lid tight in a cool, dry place. Use a dry spoon."
                      className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Section 3: Photos & Videos */}
          {activeSection === 'media' && (
            <div className="space-y-5 p-5 sm:p-6">
              <div>
                <h2 className="font-heading text-lg font-bold text-frf-forest">
                  Product Photos &amp; Media
                </h2>
                <p className="mt-0.5 text-xs text-frf-forest/65">
                  The first photo is your <strong>Main Photo</strong> shown on the shop grid. Drag
                  and drop new photos or pick reusable ones from your Media Library.
                </p>
              </div>

              {/* Selected Product Gallery */}
              {images.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                  {images.map((url, idx) => (
                    <div
                      key={url}
                      className={`overflow-hidden rounded-xl border bg-white ${
                        idx === 0
                          ? 'border-frf-forest ring-2 ring-frf-forest/15'
                          : 'border-frf-forest/15'
                      }`}
                    >
                      <div className="relative aspect-4/3 bg-frf-cream/50">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt="" className="h-full w-full object-cover" />
                        {idx === 0 && (
                          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-frf-forest px-2 py-0.5 text-[10px] font-bold text-frf-ochre">
                            <Star className="h-3 w-3 fill-current" /> Main Photo
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1 border-t border-frf-forest/10 px-2 py-1.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveImage(idx, -1)}
                            title="Move left"
                            className="rounded p-1 text-frf-forest/70 hover:bg-frf-cream disabled:opacity-30"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === images.length - 1}
                            onClick={() => moveImage(idx, 1)}
                            title="Move right"
                            className="rounded p-1 text-frf-forest/70 hover:bg-frf-cream disabled:opacity-30"
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                          {idx !== 0 && (
                            <button
                              type="button"
                              onClick={() => makeMainImage(idx)}
                              className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-frf-forest hover:bg-frf-cream"
                            >
                              Make Main
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeImageUrl(url)}
                          title="Remove photo"
                          className="rounded p-1 text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-frf-forest/20 bg-frf-cream/30 p-6 text-center text-xs text-frf-forest/65">
                  No photos added yet — upload a clear photo of your product or pick one from the
                  Media Library below.
                </div>
              )}

              {/* Drag-and-Drop Upload Area */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleDirectPhotoUpload(e.dataTransfer.files);
                }}
                className="rounded-xl border-2 border-dashed border-frf-forest/20 bg-frf-cream/25 p-5 text-center"
              >
                <CloudUpload className="mx-auto h-6 w-6 text-frf-terracotta" />
                <p className="mt-1.5 text-xs font-semibold text-frf-forest">
                  Drop photos here or browse from your device
                </p>
                <p className="mt-0.5 text-[11px] text-frf-forest/60">
                  {r2Configured
                    ? 'Supports WebP, JPG, and PNG. Automatically checked for safety before publishing.'
                    : 'Direct cloud upload activates once Cloudflare R2 keys are added. Pick from the Media Library below right now.'}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta">
                    {uploadingMedia && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {uploadingMedia ? 'Uploading…' : 'Upload Photos'}
                    <input
                      type="file"
                      multiple
                      accept="image/webp,image/jpeg,image/png"
                      disabled={uploadingMedia}
                      onChange={(e) => {
                        if (e.target.files) void handleDirectPhotoUpload(e.target.files);
                      }}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowMediaPicker((v) => !v)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-frf-forest/25 bg-white px-4 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-frf-terracotta" />
                    {showMediaPicker ? 'Hide Media Library' : 'Choose from Media Library'}
                  </button>
                </div>
                {uploadNotice && (
                  <p className="mt-2 text-[11px] font-medium text-frf-terracotta">{uploadNotice}</p>
                )}
              </div>

              {/* Paste Image URL / Path */}
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="text"
                  value={customImageUrl}
                  onChange={(e) => setCustomImageUrl(e.target.value)}
                  placeholder="Or paste an image URL / path (e.g. /products/cow-ghee-500ml.webp)"
                  className="h-9 flex-1 rounded-lg border border-frf-forest/20 px-3"
                />
                <button
                  type="button"
                  onClick={() => {
                    addImageUrl(customImageUrl);
                    setCustomImageUrl('');
                  }}
                  className="h-9 rounded-lg border border-frf-forest/25 bg-white px-3.5 font-semibold text-frf-forest hover:bg-frf-cream"
                >
                  Add Link
                </button>
              </div>

              {/* Inline Media Library Picker */}
              {showMediaPicker && (
                <div className="rounded-xl border border-frf-forest/15 bg-frf-cream/30 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-frf-forest">
                      Media Library ({filteredLibrary.length} photos)
                    </p>
                    <input
                      type="search"
                      value={mediaSearch}
                      onChange={(e) => setMediaSearch(e.target.value)}
                      placeholder="Find a photo..."
                      className="h-8 w-52 rounded-lg border border-frf-forest/20 bg-white px-2.5 text-xs"
                    />
                  </div>
                  <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-4">
                    {filteredLibrary.map((opt) => {
                      const selected = images.includes(opt.url);
                      return (
                        <button
                          key={opt.url}
                          type="button"
                          onClick={() =>
                            selected ? removeImageUrl(opt.url) : addImageUrl(opt.url)
                          }
                          className={`overflow-hidden rounded-lg border text-left transition ${
                            selected
                              ? 'border-frf-forest ring-2 ring-frf-forest/30'
                              : 'border-frf-forest/15 bg-white hover:border-frf-terracotta'
                          }`}
                        >
                          <div className="relative aspect-square bg-frf-cream/50">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={opt.url} alt={opt.filename} className="h-full w-full object-cover" />
                            {selected && (
                              <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-frf-forest text-white">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                          </div>
                          <p className="truncate px-1.5 py-1 text-[10px] font-medium text-frf-forest">
                            {opt.filename}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Optional Per-Stage Timeline Photos & Copy ("From First Rain to Life") */}
              <details
                open={journeySteps.some((s) =>
                  Object.values(s).some((v) => v.trim().length > 0),
                )}
                className="rounded-xl border border-frf-forest/15 bg-frf-cream/35 p-4"
              >
                <summary className="cursor-pointer list-none font-heading text-sm font-bold text-frf-forest">
                  From First Rain to Life — Timeline Photos &amp; Story (Optional)
                  <span className="ml-2 rounded-full bg-white px-2 py-0.5 font-sans text-[10px] font-semibold text-frf-forest/65">
                    4 stages · auto defaults if blank
                  </span>
                </summary>
                <p className="mt-1.5 text-xs text-frf-forest/70">
                  Customize the 4-stage vertical timeline shown on this product&apos;s page. Leave
                  any stage blank to automatically use category-matched village photography and
                  product details.
                </p>

                <div className="mt-4 space-y-3">
                  {(() => {
                    const selectedCategoryLabel =
                      categories.find((c) => c.id === categoryId)?.name ?? '';
                    const autoStageImages = resolveDefaultTimelineStageImages({
                      imageUrls: images,
                      categoryHint: selectedCategoryLabel,
                      isMadeToOrder: primaryVariant.isMadeToOrder,
                    });
                    return [
                      { idx: 0, fallbackLabel: 'Stage 01 · Village Farm / Origin' },
                      { idx: 1, fallbackLabel: 'Stage 02 · Picked to Order / Village Craft' },
                      { idx: 2, fallbackLabel: 'Stage 03 · Sorted & Packed / Batch-Dated' },
                      { idx: 3, fallbackLabel: 'Stage 04 · Fast Dispatch / Safe Delivery' },
                    ].map(({ idx, fallbackLabel }) => {
                    const step = journeySteps[idx]!;
                    const autoPreviewUrl = autoStageImages[idx];
                    const previewUrl = step.imageUrl || autoPreviewUrl;
                    const isPicking = pickingStageIndex === idx;
                    const stageMediaOptions: EditorMediaOption[] = [
                      ...images.map((url, i) => {
                        const base = url.split('/').pop();
                        return {
                          url,
                          filename: base ? `#${i + 1} · ${base}` : `Product photo #${i + 1}`,
                        };
                      }),
                      ...availableMedia.filter((m) => !images.includes(m.url)),
                    ];

                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-frf-forest/12 bg-white p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-frf-forest">{fallbackLabel}</span>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-frf-forest px-2.5 py-1 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta">
                              {uploadingStageIndex === idx && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              {uploadingStageIndex === idx ? 'Uploading…' : 'Upload Stage Photo'}
                              <input
                                type="file"
                                accept="image/webp,image/jpeg,image/png"
                                disabled={uploadingStageIndex !== null || uploadingMedia}
                                onChange={(e) => {
                                  if (e.target.files) {
                                    void handleStagePhotoUpload(idx, e.target.files);
                                    e.target.value = '';
                                  }
                                }}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setPickingStageIndex(isPicking ? null : idx)
                              }
                              className="rounded-lg border border-frf-forest/20 bg-frf-cream/60 px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                            >
                              {isPicking ? 'Close Picker' : 'Pick Stage Photo'}
                            </button>
                            {(step.imageUrl ||
                              step.title ||
                              step.label ||
                              step.caption ||
                              step.narrative ||
                              step.whyItMatters) && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateJourneyStep(idx, {
                                    label: '',
                                    title: '',
                                    narrative: '',
                                    whyItMatters: '',
                                    imageUrl: '',
                                    caption: '',
                                  })
                                }
                                className="text-[11px] font-medium text-frf-terracotta hover:underline"
                              >
                                Reset to Auto
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 grid gap-3 sm:grid-cols-12">
                          <div className="sm:col-span-3">
                            <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-frf-forest/12 bg-frf-cream/50">
                              {previewUrl ? (
                                <>
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={previewUrl}
                                    alt={step.title || fallbackLabel}
                                    className="h-full w-full object-cover"
                                  />
                                  <span
                                    className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                                      step.imageUrl
                                        ? 'bg-frf-forest text-frf-cream'
                                        : 'bg-white/90 text-frf-forest/80'
                                    }`}
                                  >
                                    {step.imageUrl ? 'Custom' : 'Auto'}
                                  </span>
                                </>
                              ) : (
                                <div className="flex h-full flex-col items-center justify-center p-2 text-center text-[10px] text-frf-forest/55">
                                  <ImageIcon className="mb-1 h-4 w-4 text-frf-forest/35" />
                                  Auto photo
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="grid gap-2 sm:col-span-9 sm:grid-cols-2">
                            <input
                              type="text"
                              value={step.label}
                              onChange={(e) =>
                                updateJourneyStep(idx, { label: e.target.value })
                              }
                              placeholder="Stage label (auto)"
                              className="h-9 rounded-lg border border-frf-forest/15 px-2.5 text-xs"
                            />
                            <input
                              type="text"
                              value={step.title}
                              onChange={(e) =>
                                updateJourneyStep(idx, { title: e.target.value })
                              }
                              placeholder="Stage headline (auto)"
                              className="h-9 rounded-lg border border-frf-forest/15 px-2.5 text-xs"
                            />
                            <input
                              type="text"
                              value={step.caption}
                              onChange={(e) =>
                                updateJourneyStep(idx, { caption: e.target.value })
                              }
                              placeholder="Photo caption (auto)"
                              className="h-9 rounded-lg border border-frf-forest/15 px-2.5 text-xs sm:col-span-2"
                            />
                            <textarea
                              rows={2}
                              value={step.narrative}
                              onChange={(e) =>
                                updateJourneyStep(idx, { narrative: e.target.value })
                              }
                              placeholder="Stage story (leave blank for automatic wording)"
                              className="rounded-lg border border-frf-forest/15 p-2 text-xs sm:col-span-2"
                            />
                          </div>
                        </div>

                        {isPicking && (
                          <div className="mt-3 rounded-lg border border-frf-forest/12 bg-frf-cream/30 p-3">
                            <p className="mb-2 text-[11px] font-semibold text-frf-forest">
                              Choose a photo for Stage 0{idx + 1}
                            </p>
                            <div className="grid max-h-48 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5">
                              {stageMediaOptions.slice(0, 30).map((opt) => {
                                const isCurrent = step.imageUrl === opt.url;
                                return (
                                  <button
                                    key={opt.url}
                                    type="button"
                                    onClick={() => {
                                      updateJourneyStep(idx, { imageUrl: opt.url });
                                      setPickingStageIndex(null);
                                    }}
                                    className={`overflow-hidden rounded-lg border text-left transition ${
                                      isCurrent
                                        ? 'border-frf-forest ring-2 ring-frf-forest/30'
                                        : 'border-frf-forest/15 bg-white hover:border-frf-terracotta'
                                    }`}
                                  >
                                    <div className="relative aspect-[4/3] bg-frf-cream/50">
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={opt.url}
                                        alt={opt.filename}
                                        className="h-full w-full object-cover"
                                      />
                                    </div>
                                    <p className="truncate px-1.5 py-1 text-[10px] font-medium text-frf-forest">
                                      {opt.filename}
                                    </p>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  });
                  })()}
                </div>
              </details>
            </div>
          )}

          {/* Section 4: Price */}
          {activeSection === 'price' && (
            <div className="space-y-5 p-5 sm:p-6">
              <div>
                <h2 className="font-heading text-lg font-bold text-frf-forest">Price &amp; Tax</h2>
                <p className="mt-0.5 text-xs text-frf-forest/65">
                  Set the price customers pay (GST is included automatically so checkout totals never
                  surprise buyers).
                </p>
              </div>

              {hasVariations && (
                <div className="rounded-xl border border-frf-forest/15 bg-frf-cream/55 px-4 py-3 text-xs text-frf-forest">
                  This product has <strong>{variants.length} pack variations</strong>. The prices
                  below set the default starting pack ({primaryVariant.label}); you can adjust every
                  variation&apos;s price in{' '}
                  <button
                    type="button"
                    onClick={() => setActiveSection('variations')}
                    className="font-bold text-frf-terracotta underline"
                  >
                    Options &amp; Variations
                  </button>
                  .
                </div>
              )}

              <div className="grid gap-4 text-xs sm:grid-cols-2">
                <div>
                  <label className="mb-1 flex items-center justify-between font-semibold text-frf-forest">
                    <span>Selling Price (₹) *</span>
                    <span className="font-normal text-frf-forest/50">What customer pays</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="1"
                    value={primaryVariant.salePriceRupees}
                    onChange={(e) => updatePrimaryVariant({ salePriceRupees: e.target.value })}
                    placeholder="e.g. 899"
                    className={`h-11 w-full rounded-lg border px-3 font-mono text-base font-bold ${
                      fieldErrors['variants.0.sale_price_rupees']
                        ? 'border-rose-500 bg-rose-50/40'
                        : 'border-frf-forest/20'
                    }`}
                  />
                  {fieldErrors['variants.0.sale_price_rupees'] && (
                    <p className="mt-1 text-rose-700">
                      {fieldErrors['variants.0.sale_price_rupees']}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 flex items-center justify-between font-semibold text-frf-forest">
                    <span>Original Price / MRP (₹) *</span>
                    <span className="font-normal text-frf-forest/50">Optional discount anchor</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="1"
                    value={primaryVariant.mrpRupees}
                    onChange={(e) => updatePrimaryVariant({ mrpRupees: e.target.value })}
                    placeholder="e.g. 999"
                    className="h-11 w-full rounded-lg border border-frf-forest/20 px-3 font-mono text-base"
                  />
                  {savingsRupees > 0 ? (
                    <p className="mt-1 font-semibold text-emerald-700">
                      Customers save ₹{savingsRupees} ({savingsPct}% off)
                    </p>
                  ) : (
                    <p className="mt-1 text-frf-forest/55">
                      Set higher than Selling Price to display a discount badge.
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">
                    GST Tax Rate *
                  </label>
                  <select
                    value={primaryVariant.gstRateBps}
                    onChange={(e) => {
                      const nextBps = Number(e.target.value);
                      markDirty();
                      setVariants((prev) => prev.map((v) => ({ ...v, gstRateBps: nextBps })));
                    }}
                    className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-3"
                  >
                    {GST_PRESETS.map((g) => (
                      <option key={g.bps} value={g.bps}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-frf-forest/55">
                    International orders are automatically billed at 0% export GST.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">
                    HSN Tax Code *
                  </label>
                  <input
                    type="text"
                    value={primaryVariant.hsnCode}
                    onChange={(e) => {
                      const nextHsn = e.target.value;
                      markDirty();
                      setVariants((prev) => prev.map((v) => ({ ...v, hsnCode: nextHsn })));
                    }}
                    placeholder="e.g. 0405 (Ghee), 0910 (Turmeric), 1508 (Oil)"
                    className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
                  />
                  <p className="mt-1 text-frf-forest/55">
                    4–8 digit Indian tax code printed on customer GST invoices.
                  </p>
                </div>

                {!hasVariations && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-semibold text-frf-forest">
                      Pack Size Label *
                    </label>
                    <input
                      type="text"
                      value={primaryVariant.label}
                      onChange={(e) => updatePrimaryVariant({ label: e.target.value })}
                      placeholder="e.g. 500 ml Glass Jar"
                      className="h-10 w-full rounded-lg border border-frf-forest/20 px-3"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Section 5: Options & Variations (Smart Adaptive) */}
          {activeSection === 'variations' && (
            <div className="space-y-5 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-heading text-lg font-bold text-frf-forest">
                    Options &amp; Variations
                  </h2>
                  <p className="mt-0.5 text-xs text-frf-forest/65">
                    Sell multiple pack sizes (like 250g, 500g, 1kg) or export-friendly PET bottles
                    under one product.
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-frf-forest/20 bg-frf-cream/50 px-3 py-2 text-xs font-semibold text-frf-forest">
                  <input
                    type="checkbox"
                    checked={hasVariations}
                    onChange={(e) => {
                      setHasVariations(e.target.checked);
                      markDirty();
                    }}
                    className="h-4 w-4 accent-frf-forest"
                  />
                  This product has multiple options
                </label>
              </div>

              {!hasVariations ? (
                <div className="rounded-xl border border-dashed border-frf-forest/20 bg-frf-cream/30 p-6 text-center">
                  <p className="text-sm font-semibold text-frf-forest">
                    Single pack size ({primaryVariant.label})
                  </p>
                  <p className="mx-auto mt-1 max-w-md text-xs text-frf-forest/65">
                    No variation setup needed! Turn on the switch above anytime if you want to sell
                    multiple sizes, weights, or packaging options.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Option Generator */}
                  <div className="rounded-xl border border-frf-forest/15 bg-frf-cream/35 p-4 text-xs">
                    <p className="font-bold text-frf-forest">Quick Variation Builder</p>
                    <p className="mt-0.5 text-frf-forest/65">
                      Type comma-separated choices (like <code>250g, 500g, 1kg</code>) and click
                      Generate.
                    </p>
                    <div className="mt-3 space-y-2">
                      {optionGroups.map((grp, idx) => (
                        <div key={idx} className="grid gap-2 sm:grid-cols-3">
                          <input
                            type="text"
                            value={grp.name}
                            onChange={(e) =>
                              setOptionGroups((prev) =>
                                prev.map((g, i) => (i === idx ? { ...g, name: e.target.value } : g)),
                              )
                            }
                            placeholder="Option name (e.g. Size)"
                            className="h-9 rounded-lg border border-frf-forest/20 bg-white px-2.5"
                          />
                          <input
                            type="text"
                            value={grp.rawValues}
                            onChange={(e) =>
                              setOptionGroups((prev) =>
                                prev.map((g, i) =>
                                  i === idx ? { ...g, rawValues: e.target.value } : g,
                                ),
                              )
                            }
                            placeholder="Values separated by commas"
                            className="h-9 rounded-lg border border-frf-forest/20 bg-white px-2.5 sm:col-span-2"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setOptionGroups((prev) => [
                            ...prev,
                            { name: 'Packaging', rawValues: 'Glass Jar, Export PET' },
                          ])
                        }
                        className="h-8 rounded-lg border border-frf-forest/25 bg-white px-3 text-[11px] font-semibold text-frf-forest hover:bg-frf-cream"
                      >
                        + Add Another Option (e.g. Packaging)
                      </button>
                      <button
                        type="button"
                        onClick={handleGenerateCombinations}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-frf-forest px-3.5 text-[11px] font-semibold text-frf-cream hover:bg-frf-terracotta"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Generate Variations
                      </button>
                    </div>
                  </div>

                  {/* Editable Active Variations Table */}
                  <div className="space-y-3">
                    {activeVariantEntries.map(({ variant: v, index: idx }, visibleIdx) => (
                      <div
                        key={v.id ?? `new-${idx}`}
                        className="rounded-xl border border-frf-forest/15 bg-white p-3.5 text-xs"
                      >
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <span className="font-bold text-frf-forest">
                            Variation #{visibleIdx + 1} {v.id ? '(Saved)' : '(New)'}
                          </span>
                          {activeVariantEntries.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeVariation(idx)}
                              title={
                                v.id
                                  ? 'Hide from storefront and move to Archived Variations (click Save to apply)'
                                  : 'Remove this unsaved variation'
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline"
                            >
                              <Trash2 className="h-3 w-3" />
                              {v.id ? 'Archive & Hide' : 'Remove'}
                            </button>
                          )}
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
                          <div className="lg:col-span-2">
                            <label className="mb-0.5 block text-[10px] font-semibold text-frf-forest/70">
                              Option Name *
                            </label>
                            <input
                              type="text"
                              value={v.label}
                              onChange={(e) => updateVariant(idx, { label: e.target.value })}
                              className="h-9 w-full rounded-lg border border-frf-forest/20 px-2.5"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-frf-forest/70">
                              Product Code (SKU) *
                            </label>
                            {(() => {
                              const currentSku = v.sku.trim().toUpperCase();
                              const isDupSku =
                                Boolean(currentSku) &&
                                variants.some(
                                  (other, otherIdx) =>
                                    otherIdx !== idx &&
                                    other.sku.trim().toUpperCase() === currentSku,
                                );
                              return (
                                <>
                                  <div className="flex gap-1">
                                    <input
                                      type="text"
                                      value={v.sku}
                                      onChange={(e) => updateVariant(idx, { sku: e.target.value })}
                                      className={`h-9 min-w-0 flex-1 rounded-lg border px-2 font-mono uppercase ${
                                        isDupSku
                                          ? 'border-rose-500 bg-rose-50/50 text-rose-900'
                                          : 'border-frf-forest/20'
                                      }`}
                                    />
                                    <button
                                      type="button"
                                      title="Auto-generate unique village-scoped SKU"
                                      onClick={() => {
                                        const otherSkus = new Set(
                                          variants
                                            .filter((_, otherIdx) => otherIdx !== idx)
                                            .map((other) => other.sku.trim().toUpperCase())
                                            .filter(Boolean),
                                        );
                                        updateVariant(idx, {
                                          sku: ensureUniqueSku(
                                            generateSkuFromParts(
                                              title || 'ITEM',
                                              v.label || `P${idx + 1}`,
                                              skuOriginHint,
                                            ),
                                            otherSkus,
                                          ),
                                        });
                                      }}
                                      className="h-9 shrink-0 rounded-lg border border-frf-forest/20 bg-frf-cream/60 px-2 text-[10px] font-semibold text-frf-forest hover:bg-frf-cream"
                                    >
                                      Auto
                                    </button>
                                  </div>
                                  {isDupSku && (
                                    <p className="mt-1 text-[10px] font-semibold text-rose-700">
                                      Duplicate code — click Auto for a unique SKU.
                                    </p>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-frf-forest/70">
                              Selling ₹ *
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={v.salePriceRupees}
                              onChange={(e) =>
                                updateVariant(idx, { salePriceRupees: e.target.value })
                              }
                              className="h-9 w-full rounded-lg border border-frf-forest/20 px-2 font-mono"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-frf-forest/70">
                              Original ₹ *
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={v.mrpRupees}
                              onChange={(e) => updateVariant(idx, { mrpRupees: e.target.value })}
                              className="h-9 w-full rounded-lg border border-frf-forest/20 px-2 font-mono"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-frf-forest/70">
                              {v.id ? 'Active' : v.isMadeToOrder ? 'Fulfillment' : 'Opening Stock'}
                            </label>
                            {v.id ? (
                              <label className="flex h-9 items-center gap-1.5 font-semibold text-frf-forest">
                                <input
                                  type="checkbox"
                                  checked={v.isActive}
                                  onChange={(e) => updateVariant(idx, { isActive: e.target.checked })}
                                  className="h-4 w-4 accent-frf-forest"
                                />
                                Available
                              </label>
                            ) : v.isMadeToOrder ? (
                              <span className="flex h-9 items-center font-semibold text-frf-terracotta">
                                Made to order
                              </span>
                            ) : (
                              <input
                                type="number"
                                min={0}
                                value={v.openingStock}
                                onChange={(e) =>
                                  updateVariant(idx, { openingStock: e.target.value })
                                }
                                className="h-9 w-full rounded-lg border border-frf-forest/20 px-2 font-mono"
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={addBlankVariation}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-frf-forest/25 bg-white px-3.5 text-xs font-semibold text-frf-forest hover:bg-frf-cream"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Another Variation
                  </button>

                  {archivedVariantEntries.length > 0 && (
                    <details className="rounded-xl border border-frf-forest/12 bg-frf-cream/35 p-3.5 text-xs">
                      <summary className="cursor-pointer font-semibold text-frf-forest/80 hover:text-frf-forest">
                        Archived / Hidden Variations ({archivedVariantEntries.length}) — hidden from
                        storefront
                      </summary>
                      <p className="mt-1.5 text-[11px] text-frf-forest/65">
                        Saved variations are archived instead of permanently deleted so past orders,
                        batches, and GST invoices stay intact. Click Save to persist changes.
                      </p>
                      <div className="mt-3 space-y-2">
                        {archivedVariantEntries.map(({ variant: v, index: idx }) => (
                          <div
                            key={v.id ?? `archived-${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-frf-forest/10 bg-white px-3 py-2"
                          >
                            <div>
                              <p className="font-semibold text-frf-forest/80 line-through">
                                {v.label}
                              </p>
                              <p className="font-mono text-[11px] text-frf-forest/55">
                                {v.sku} · ₹{v.salePriceRupees}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => restoreVariation(idx)}
                              className="rounded-lg border border-frf-forest/20 bg-frf-cream/60 px-3 py-1 text-[11px] font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta"
                            >
                              Restore
                            </button>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section 6: Stock & Inventory */}
          {activeSection === 'inventory' && (
            <div className="space-y-5 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-heading text-lg font-bold text-frf-forest">
                    Stock &amp; Inventory
                  </h2>
                  <p className="mt-0.5 text-xs text-frf-forest/65">
                    Keep stock accurate so customers never order sold-out batches. Older harvest
                    batches are automatically packed first so food stays fresh.
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-frf-forest/20 bg-frf-cream/50 px-3 py-2 text-xs font-semibold text-frf-forest">
                  <input
                    type="checkbox"
                    checked={trackStock}
                    onChange={(e) => {
                      setTrackStock(e.target.checked);
                      markDirty();
                    }}
                    className="h-4 w-4 accent-frf-forest"
                  />
                  Track Stock
                </label>
              </div>

              <div className="grid gap-4 text-xs sm:grid-cols-2">
                {/* Seasonal Harvest Window (Time-Limited Selling) */}
                <div className="rounded-xl border border-frf-ochre/40 bg-frf-cream/50 p-4 sm:col-span-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <label className="flex min-h-10 cursor-pointer items-start gap-2.5 font-semibold text-frf-forest">
                      <input
                        type="checkbox"
                        checked={isSeasonal}
                        onChange={(e) => {
                          setIsSeasonal(e.target.checked);
                          markDirty();
                        }}
                        className="mt-0.5 h-4 w-4 accent-frf-forest"
                      />
                      <span>
                        <span className="inline-flex items-center gap-1.5 font-bold text-frf-forest">
                          <Calendar className="h-3.5 w-3.5 text-frf-terracotta" />
                          Seasonal Harvest Product (sell only during a specific window)
                        </span>
                        <span className="mt-0.5 block font-normal text-frf-forest/65">
                          Keep the product story &amp; timeline visible year-round, while automatically
                          allowing orders only between your harvest start and end dates (IST).
                        </span>
                      </span>
                    </label>
                    {isSeasonal && (() => {
                      const preview = evaluateSeasonalWindow(
                        {
                          isSeasonal: true,
                          seasonLabel,
                          seasonStartsOn,
                          seasonEndsOn,
                          estimatedDispatchDate,
                        },
                        getTodayIstIso(),
                      );
                      const pillClass =
                        preview.status === 'IN_SEASON'
                          ? 'bg-emerald-100 text-emerald-800'
                          : preview.status === 'UPCOMING'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-frf-forest/10 text-frf-forest/75';
                      return (
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${pillClass}`}>
                          {preview.status === 'IN_SEASON'
                            ? 'In Season Now'
                            : preview.status === 'UPCOMING'
                              ? 'Upcoming Window'
                              : 'Window Closed'}
                        </span>
                      );
                    })()}
                  </div>

                  {isSeasonal && (
                    <div className="mt-3.5 space-y-3 border-t border-frf-forest/10 pt-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium text-frf-forest/60">Quick season:</span>
                        {[
                          { label: 'Summer Harvest · Apr – Jun', start: '04-01', end: '06-30', crossYear: false },
                          { label: 'Winter Harvest · Nov – Feb', start: '11-01', end: '02-28', crossYear: true },
                          { label: 'Monsoon Harvest · Jul – Oct', start: '07-01', end: '10-31', crossYear: false },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              const today = getTodayIstIso();
                              const currentYear = Number(today.slice(0, 4));
                              let startYear = currentYear;
                              let endYear = preset.crossYear ? currentYear + 1 : currentYear;
                              if (`${endYear}-${preset.end}` < today) {
                                startYear += 1;
                                endYear += 1;
                              }
                              setSeasonLabel(preset.label);
                              setSeasonStartsOn(`${startYear}-${preset.start}`);
                              setSeasonEndsOn(`${endYear}-${preset.end}`);
                              markDirty();
                            }}
                            className="rounded-full border border-frf-forest/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <label className="mb-1 flex items-center justify-between font-semibold text-frf-forest">
                            <span>Season Badge Label</span>
                            <span className="font-normal text-frf-forest/50">Optional · shown on shop card</span>
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={seasonLabel}
                            onChange={(e) => {
                              setSeasonLabel(e.target.value);
                              markDirty();
                            }}
                            placeholder="e.g. Summer Harvest · Apr – Jun"
                            className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-3"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block font-semibold text-frf-forest">
                            Orders Open Date (IST) *
                          </label>
                          <input
                            type="date"
                            value={seasonStartsOn}
                            onChange={(e) => {
                              setSeasonStartsOn(e.target.value);
                              markDirty();
                            }}
                            className={`h-10 w-full rounded-lg border bg-white px-2.5 ${
                              fieldErrors.season_starts_on
                                ? 'border-rose-500 bg-rose-50/40'
                                : 'border-frf-forest/20'
                            }`}
                          />
                          {fieldErrors.season_starts_on && (
                            <p className="mt-1 text-rose-700">{fieldErrors.season_starts_on}</p>
                          )}
                        </div>

                        <div>
                          <label className="mb-1 block font-semibold text-frf-forest">
                            Orders Close Date (IST) *
                          </label>
                          <input
                            type="date"
                            value={seasonEndsOn}
                            onChange={(e) => {
                              setSeasonEndsOn(e.target.value);
                              markDirty();
                            }}
                            className={`h-10 w-full rounded-lg border bg-white px-2.5 ${
                              fieldErrors.season_ends_on
                                ? 'border-rose-500 bg-rose-50/40'
                                : 'border-frf-forest/20'
                            }`}
                          />
                          {fieldErrors.season_ends_on && (
                            <p className="mt-1 text-rose-700">{fieldErrors.season_ends_on}</p>
                          )}
                        </div>

                        <div className="sm:col-span-2">
                          <label className="mb-1 flex items-center justify-between font-semibold text-frf-forest">
                            <span>Estimated Dispatch Date</span>
                            <span className="font-normal text-frf-forest/50">Optional · shown to shoppers</span>
                          </label>
                          <input
                            type="date"
                            value={estimatedDispatchDate}
                            onChange={(e) => {
                              setEstimatedDispatchDate(e.target.value);
                              markDirty();
                            }}
                            className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5 sm:w-64"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-frf-forest/15 bg-frf-cream/40 p-4 sm:col-span-2">
                  <label className="flex min-h-11 items-center gap-2 font-semibold text-frf-forest">
                    <input
                      type="checkbox"
                      checked={primaryVariant.isMadeToOrder}
                      onChange={(e) => setMadeToOrderForProduct(e.target.checked)}
                      className="h-4 w-4 accent-frf-forest"
                    />
                    Made to order after a customer pays
                  </label>
                  {primaryVariant.isMadeToOrder && (
                    <div className="mt-3 space-y-3">
                      {mode === 'edit' && initialData.id && (
                        <MtoWindowQuickControl
                          productId={initialData.id}
                          initialAvailableTotal={initialData.mtoAvailableTotal ?? 0}
                          variantCount={variants.filter((v) => v.isActive && v.isMadeToOrder).length}
                          compact
                        />
                      )}
                      <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-semibold text-frf-forest">
                          Dispatch within (days — 1 = within 24 hours)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={14}
                          value={primaryVariant.madeToOrderDispatchDays}
                          onChange={(e) =>
                            updateMadeToOrderProductSettings({
                              madeToOrderDispatchDays: e.target.value,
                            })
                          }
                          className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-frf-forest">
                          {mode === 'edit'
                            ? 'Add fresh harvest capacity (packs)'
                            : 'Open a harvest window (packs)'}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100000}
                          value={primaryVariant.harvestWindowCapacity}
                          onChange={(e) =>
                            updateMadeToOrderProductSettings({
                              harvestWindowCapacity: e.target.value,
                            })
                          }
                          className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
                        />
                      </div>
                      <p className="text-frf-forest/65 sm:col-span-2">
                        Only paid orders consume this capacity. Set a new capacity to explicitly open
                        another window; capacity never replenishes automatically.
                      </p>
                      </div>
                    </div>
                  )}
                </div>

                {hasVariations ? (
                  <div className="rounded-xl border border-frf-forest/15 bg-white p-4 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-frf-forest">
                          Pack Codes (SKUs) &amp; Stock Managed per Variation (
                          {activeVariantEntries.length} active
                          {archivedVariantEntries.length > 0
                            ? `, ${archivedVariantEntries.length} archived`
                            : ''}
                          )
                        </p>
                        <p className="mt-0.5 text-frf-forest/65">
                          Each pack size has its own unique village-scoped SKU (
                          <code className="font-mono">FRF-VILLAGE-ITEM-PACK</code>) so codes never
                          clash across producers.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSection('variations')}
                        className="inline-flex h-9 items-center gap-1 rounded-lg border border-frf-forest/20 bg-frf-cream/60 px-3 text-xs font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta"
                      >
                        Edit SKUs in Options &amp; Variations →
                      </button>
                    </div>
                    <div className="mt-3 divide-y divide-frf-forest/8 rounded-lg border border-frf-forest/10 bg-frf-cream/25">
                      {activeVariantEntries.map(({ variant: v, index: idx }, visibleIdx) => (
                        <div
                          key={v.id ?? `summary-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <span className="font-semibold text-frf-forest">
                            {v.label || `Variation #${visibleIdx + 1}`}
                          </span>
                          <div className="flex items-center gap-3">
                            <code className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-frf-forest">
                              {v.sku || 'SKU missing'}
                            </code>
                            <span className="text-[11px] text-frf-forest/65">
                              {v.isMadeToOrder
                                ? 'Made to order'
                                : mode === 'create'
                                  ? `Opening stock: ${v.openingStock || '0'}`
                                  : v.isActive
                                    ? 'Active'
                                    : 'Paused'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="mb-1 block font-semibold text-frf-forest">
                        Product Code (SKU) *
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={primaryVariant.sku}
                          onChange={(e) => updatePrimaryVariant({ sku: e.target.value })}
                          placeholder="e.g. FRF-AMBA-DRUMST-500G"
                          className={`h-10 flex-1 rounded-lg border px-3 font-mono uppercase ${
                            fieldErrors['variants.0.sku']
                              ? 'border-rose-500 bg-rose-50/40'
                              : 'border-frf-forest/20'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updatePrimaryVariant({
                              sku: generateSkuFromParts(
                                title || 'PROD',
                                primaryVariant.label,
                                skuOriginHint,
                              ),
                            })
                          }
                          className="h-10 rounded-lg border border-frf-forest/20 bg-frf-cream/60 px-3 font-semibold text-frf-forest hover:bg-frf-cream"
                        >
                          Auto
                        </button>
                      </div>
                      <p className="mt-1 text-frf-forest/55">
                        Unique code per village pack (e.g. <code>FRF-VILLAGE-ITEM-PACK</code>) for
                        packing slips and invoices.
                      </p>
                    </div>

                    {trackStock && mode === 'create' && !primaryVariant.isMadeToOrder && (
                      <div>
                        <label className="mb-1 block font-semibold text-frf-forest">
                          Starting Stock Quantity *
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={primaryVariant.openingStock}
                          onChange={(e) => updatePrimaryVariant({ openingStock: e.target.value })}
                          className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
                        />
                        <p className="mt-1 text-frf-forest/55">
                          How many jars/packs are ready to sell right now.
                        </p>
                      </div>
                    )}
                  </>
                )}

                {trackStock && mode === 'create' && !primaryVariant.isMadeToOrder && (
                  <>
                    <div>
                      <label className="mb-1 flex items-center justify-between font-semibold text-frf-forest">
                        <span>Harvest Batch Code</span>
                        <span className="font-normal text-frf-forest/50">Auto-filled if blank</span>
                      </label>
                      <input
                        type="text"
                        value={primaryVariant.batchCode}
                        onChange={(e) => updatePrimaryVariant({ batchCode: e.target.value })}
                        placeholder="e.g. FRF-GHEE-2612A"
                        className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono uppercase"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block font-semibold text-frf-forest">
                          Harvest / Packed Date
                        </label>
                        <input
                          type="date"
                          value={primaryVariant.harvestDate}
                          onChange={(e) => updatePrimaryVariant({ harvestDate: e.target.value })}
                          className="h-10 w-full rounded-lg border border-frf-forest/20 px-2.5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-frf-forest">
                          Best Before Date
                        </label>
                        <input
                          type="date"
                          value={primaryVariant.expiryDate}
                          onChange={(e) => updatePrimaryVariant({ expiryDate: e.target.value })}
                          className="h-10 w-full rounded-lg border border-frf-forest/20 px-2.5"
                        />
                      </div>
                    </div>
                  </>
                )}

                {mode === 'edit' && (
                  <div className="rounded-xl border border-frf-forest/15 bg-frf-cream/40 p-4 sm:col-span-2">
                    <p className="font-semibold text-frf-forest">
                      Live Harvest Batch Stock Management
                    </p>
                    <p className="mt-1 text-frf-forest/70">
                      To protect active customer reservations, live stock adjustments (`+ / -`) and
                      new harvest batches are logged atomically on the{' '}
                      <Link
                        href={
                          role === 'admin' && initialData.id
                            ? `/admin/products/${initialData.id}`
                            : '/admin/inventory'
                        }
                        className="font-bold text-frf-terracotta underline"
                      >
                        Product Batch Manager
                      </Link>
                      .
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Section 7: Delivery & Shipping */}
          {activeSection === 'shipping' && (
            <div className="space-y-5 p-5 sm:p-6">
              <div>
                <h2 className="font-heading text-lg font-bold text-frf-forest">
                  Delivery &amp; Shipping
                </h2>
                <p className="mt-0.5 text-xs text-frf-forest/65">
                  Weight and packaging determine courier rates accurately across India and weekly
                  global exports.
                </p>
              </div>

              <div className="grid gap-4 text-xs sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">
                    Packaging Container *
                  </label>
                  <select
                    value={primaryVariant.packagingType}
                    onChange={(e) =>
                      updatePrimaryVariant({ packagingType: e.target.value as PackagingType })
                    }
                    className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-3"
                  >
                    {PACKAGING_LABELS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">
                    Shipping Method *
                  </label>
                  <select
                    value={primaryVariant.shippingProfileId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      markDirty();
                      setVariants((prev) => prev.map((v) => ({ ...v, shippingProfileId: nextId })));
                    }}
                    className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-3"
                  >
                    {shippingProfiles.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">
                    Food Net Weight (grams) *
                  </label>
                  <input
                    type="number"
                    min={10}
                    value={primaryVariant.netWeightGrams}
                    onChange={(e) => updatePrimaryVariant({ netWeightGrams: e.target.value })}
                    className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
                  />
                  <p className="mt-1 text-frf-forest/55">Weight of the food inside (e.g. 500).</p>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">
                    Packed Shipping Weight (grams) *
                  </label>
                  <input
                    type="number"
                    min={10}
                    value={primaryVariant.grossWeightGrams}
                    onChange={(e) => updatePrimaryVariant({ grossWeightGrams: e.target.value })}
                    className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
                  />
                  <p className="mt-1 text-frf-forest/55">
                    Includes jar + protective bubble wrap (e.g. 720).
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold text-frf-forest">
                    Box Dimensions — Length × Width × Height (cm)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      min={2}
                      value={primaryVariant.lengthCm}
                      onChange={(e) => updatePrimaryVariant({ lengthCm: e.target.value })}
                      placeholder="Length"
                      className="h-10 rounded-lg border border-frf-forest/20 px-3 font-mono"
                    />
                    <input
                      type="number"
                      min={2}
                      value={primaryVariant.widthCm}
                      onChange={(e) => updatePrimaryVariant({ widthCm: e.target.value })}
                      placeholder="Width"
                      className="h-10 rounded-lg border border-frf-forest/20 px-3 font-mono"
                    />
                    <input
                      type="number"
                      min={2}
                      value={primaryVariant.heightCm}
                      onChange={(e) => updatePrimaryVariant({ heightCm: e.target.value })}
                      placeholder="Height"
                      className="h-10 rounded-lg border border-frf-forest/20 px-3 font-mono"
                    />
                  </div>
                </div>

                {/* Smart Progressive Export Toggle */}
                <div className="rounded-xl border border-frf-forest/15 bg-frf-cream/35 p-4 sm:col-span-2">
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={isExportEligible}
                      onChange={(e) => {
                        setIsExportEligible(e.target.checked);
                        markDirty();
                      }}
                      className="mt-0.5 h-4 w-4 accent-frf-forest"
                    />
                    <span>
                      <span className="flex items-center gap-1.5 font-bold text-frf-forest">
                        <Globe className="h-3.5 w-3.5 text-frf-terracotta" />
                        Ship Internationally (Weekly Friday Export Batch)
                      </span>
                      <span className="mt-0.5 block text-frf-forest/65">
                        Turn on for shelf-stable items (spices, oils, pickles, millets) allowed to
                        ship abroad to USA, UK, UAE, Singapore &amp; Canada.
                      </span>
                    </span>
                  </label>

                  {isExportEligible && (
                    <div className="mt-3 grid gap-3 border-t border-frf-forest/10 pt-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-semibold text-frf-forest">
                          Export Customs HS Code (8-digit)
                        </label>
                        <input
                          type="text"
                          value={exportHsCode}
                          onChange={(e) => {
                            setExportHsCode(e.target.value);
                            markDirty();
                          }}
                          placeholder="e.g. 09103030"
                          className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 font-mono"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-frf-forest">
                          Min Remaining Shelf Life for Export (days)
                        </label>
                        <input
                          type="number"
                          min={15}
                          value={minShippableDaysIntl}
                          onChange={(e) => {
                            setMinShippableDaysIntl(e.target.value);
                            markDirty();
                          }}
                          className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-3 font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Section 8: Search Engine Settings */}
          {activeSection === 'seo' && (
            <div className="space-y-5 p-5 sm:p-6">
              <div>
                <h2 className="font-heading text-lg font-bold text-frf-forest">
                  Search Engine Settings
                </h2>
                <p className="mt-0.5 text-xs text-frf-forest/65">
                  Optional — we automatically create a clean web address and Google listing from
                  your product name.
                </p>
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">
                    Product Web Link (URL)
                  </label>
                  <div className="flex items-center overflow-hidden rounded-lg border border-frf-forest/20">
                    <span className="bg-frf-cream/60 px-3 py-2.5 font-mono text-[11px] text-frf-forest/65">
                      firstrainfarms.com/products/
                    </span>
                    <input
                      type="text"
                      value={slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                        markDirty();
                      }}
                      placeholder="bilona-cultured-cow-ghee"
                      className="h-10 flex-1 bg-white px-2.5 font-mono"
                    />
                  </div>
                </div>

                {/* Live Google Search Preview */}
                <div className="rounded-xl border border-frf-forest/12 bg-[#FAF8F3] p-4">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-frf-forest/55">
                    Live Google Search Preview
                  </p>
                  <p className="text-[11px] text-emerald-800">
                    https://firstrainfarms.com/products/{slug || 'your-product'}
                  </p>
                  <p className="mt-0.5 text-base font-semibold text-[#1a0dab]">
                    {title || 'Your Product Name'} | First Rain Farms
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-frf-forest/75">
                    {subtitle ||
                      descriptionMd ||
                      'Pure direct-from-village Indian harvest crafted by verified farmers. Small-batch and QR batch traceable.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Section 9: Advanced Settings */}
          {activeSection === 'advanced' && (
            <div className="space-y-5 p-5 sm:p-6">
              <div>
                <h2 className="font-heading text-lg font-bold text-frf-forest">
                  Advanced Settings
                </h2>
                <p className="mt-0.5 text-xs text-frf-forest/65">
                  Sensible defaults are already set for you. Only adjust these if you have specific
                  food safety or country rules.
                </p>
              </div>

              <div className="grid gap-4 text-xs sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">
                    Minimum Domestic Shelf-Life Buffer (days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={minShippableDays}
                    onChange={(e) => {
                      setMinShippableDays(e.target.value);
                      markDirty();
                    }}
                    className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono"
                  />
                  <p className="mt-1 text-frf-forest/55">
                    Stop shipping a batch when fewer than this many days remain before expiry
                    (default: 15 days).
                  </p>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-frf-forest">
                    Restricted Export Countries (2-letter codes)
                  </label>
                  <input
                    type="text"
                    value={restrictedCountriesText}
                    onChange={(e) => {
                      setRestrictedCountriesText(e.target.value);
                      markDirty();
                    }}
                    placeholder="e.g. AU, NZ (optional)"
                    className="h-10 w-full rounded-lg border border-frf-forest/20 px-3 font-mono uppercase"
                  />
                  <p className="mt-1 text-frf-forest/55">
                    Block checkout to countries with strict dairy/seed customs rules.
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-frf-forest">
                    <input
                      type="checkbox"
                      checked={primaryVariant.isTrialSize}
                      onChange={(e) => updatePrimaryVariant({ isTrialSize: e.target.checked })}
                      className="h-4 w-4 accent-frf-forest"
                    />
                    Highlight as a Trial / Starter Pack in storefront filters
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Section Stepper Footer */}
          <div className="flex items-center justify-between border-t border-frf-forest/10 bg-frf-cream/25 px-5 py-3 text-xs">
            {prevSection ? (
              <button
                type="button"
                onClick={() => setActiveSection(prevSection.id)}
                className="inline-flex items-center gap-1.5 font-semibold text-frf-forest hover:text-frf-terracotta"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {prevSection.label}
              </button>
            ) : (
              <span />
            )}
            {nextSection ? (
              <button
                type="button"
                onClick={() => setActiveSection(nextSection.id)}
                className="inline-flex items-center gap-1.5 font-semibold text-frf-forest hover:text-frf-terracotta"
              >
                Next: {nextSection.label}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <span className="text-frf-forest/55">All sections reviewed</span>
            )}
          </div>
        </section>

        {/* COLUMN 3 — Sticky Right Sidebar: Publish, Organization & Checklist */}
        <aside className="space-y-4 lg:sticky lg:top-16">
          {/* Panel 1: Publish */}
          <div className="rounded-xl border border-frf-forest/12 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between border-b border-frf-forest/10 pb-2.5">
              <h3 className="font-heading text-xs font-bold uppercase tracking-wider text-frf-forest">
                Publish
              </h3>
              <StatusBadge status={approvalStatus} />
            </div>

            <div className="mt-3 space-y-2.5 text-xs">
              {role === 'admin' && canPublishDirectly && mode === 'edit' && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-frf-forest/75">
                    Storefront Status
                  </label>
                  <select
                    value={approvalStatus}
                    onChange={(e) => {
                      setApprovalStatus(
                        e.target.value as ProductEditorInitialData['approvalStatus'],
                      );
                      markDirty();
                    }}
                    className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5 text-xs"
                  >
                    <option value="APPROVED">Published (Visible in Shop)</option>
                    <option value="DRAFT">Draft (Hidden)</option>
                    <option value="PENDING_REVIEW">Pending Review</option>
                    <option value="REJECTED">Rejected</option>
                    <option value="ARCHIVED">Archived</option>
                  </select>
                </div>
              )}

              {/* Primary Action */}
              {canPublishDirectly ? (
                <button
                  type="button"
                  disabled={savingIntent !== null}
                  onClick={() =>
                    void submitProduct(mode === 'edit' ? approvalStatus : 'APPROVED')
                  }
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta disabled:opacity-50"
                >
                  {savingIntent === 'APPROVED' || (mode === 'edit' && savingIntent === approvalStatus) ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  {mode === 'create' ? 'Publish Product Live' : 'Update Product'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={savingIntent !== null}
                  onClick={() => void submitProduct('PENDING_REVIEW')}
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta disabled:opacity-50"
                >
                  {savingIntent === 'PENDING_REVIEW' && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  Submit for Approval
                </button>
              )}

              {/* Secondary Draft Action */}
              <button
                type="button"
                disabled={savingIntent !== null}
                onClick={() => void submitProduct('DRAFT')}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-4 text-xs font-semibold text-frf-forest hover:bg-frf-cream disabled:opacity-50"
              >
                {savingIntent === 'DRAFT' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save as Draft
              </button>

              {role === 'vendor' && (
                <p className="text-[11px] leading-relaxed text-frf-forest/60">
                  Submitted products are reviewed by the First Rain Farms team before going live on
                  the storefront.
                </p>
              )}
            </div>
          </div>

          {/* Panel 2: Product Organization */}
          <div className="rounded-xl border border-frf-forest/12 bg-white p-4 text-xs shadow-2xs">
            <h3 className="border-b border-frf-forest/10 pb-2.5 font-heading text-xs font-bold uppercase tracking-wider text-frf-forest">
              Organization
            </h3>
            <div className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-frf-forest/75">
                  Product Category *
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value);
                    markDirty();
                  }}
                  className={`h-9 w-full rounded-lg border bg-white px-2.5 ${
                    fieldErrors.category_id ? 'border-rose-500 bg-rose-50/40' : 'border-frf-forest/20'
                  }`}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {fieldErrors.category_id && (
                  <p className="mt-1 text-[11px] text-rose-700">{fieldErrors.category_id}</p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-frf-forest/75">
                  Village Producer
                </label>
                {role === 'admin' ? (
                  <select
                    value={vendorId}
                    onChange={(e) => {
                      setVendorId(e.target.value);
                      markDirty();
                    }}
                    className="h-9 w-full rounded-lg border border-frf-forest/20 bg-white px-2.5"
                  >
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="rounded-lg bg-frf-cream/55 px-2.5 py-2 font-semibold text-frf-forest">
                    {vendorDisplayName ?? 'Your Village Farm'}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-frf-forest/8 pt-2.5 text-[11px]">
                <span className="text-frf-forest/65">Availability</span>
                <button
                  type="button"
                  onClick={() => setActiveSection('inventory')}
                  className="font-semibold text-frf-forest hover:text-frf-terracotta"
                >
                  {isSeasonal
                    ? seasonStartsOn && seasonEndsOn
                      ? `Seasonal (${seasonStartsOn.slice(5)} → ${seasonEndsOn.slice(5)})`
                      : 'Seasonal Window'
                    : 'Year-Round'}
                </button>
              </div>

              <div className="flex items-center justify-between border-t border-frf-forest/8 pt-2.5 text-[11px]">
                <span className="text-frf-forest/65">Shipping Reach</span>
                <button
                  type="button"
                  onClick={() => setActiveSection('shipping')}
                  className="font-semibold text-frf-forest hover:text-frf-terracotta"
                >
                  {isExportEligible ? 'India + Global Export' : 'India Only'}
                </button>
              </div>
            </div>
          </div>

          {/* Panel 3: Readiness Checklist */}
          <div className="rounded-xl border border-frf-forest/12 bg-white p-4 text-xs shadow-2xs">
            <div className="flex items-center justify-between border-b border-frf-forest/10 pb-2">
              <h3 className="font-heading text-xs font-bold uppercase tracking-wider text-frf-forest">
                Readiness
              </h3>
              <span className="font-mono text-[11px] font-bold text-frf-forest">
                {readyCount}/{readinessChecklist.length}
              </span>
            </div>
            <ul className="mt-2.5 space-y-1.5">
              {readinessChecklist.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={() => setActiveSection(item.section)}
                    className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[11px] hover:bg-frf-cream/60"
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                        item.done
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'border border-frf-forest/25 bg-white'
                      }`}
                    >
                      {item.done && <Check className="h-2.5 w-2.5" />}
                    </span>
                    <span className={item.done ? 'text-frf-forest/70 line-through' : 'font-medium text-frf-forest'}>
                      {item.label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
