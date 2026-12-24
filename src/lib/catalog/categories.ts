export interface CategoryRecordLike {
  id: string;
  slug: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface HierarchicalCategoryRow<T extends CategoryRecordLike> {
  category: T;
  depth: 0 | 1;
  parentName: string | null;
  parentIsActive: boolean;
  childCount: number;
}

function compareCategories(a: CategoryRecordLike, b: CategoryRecordLike): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.name.localeCompare(b.name);
}

/**
 * Returns categories ordered in a strict 2-level hierarchy:
 * each top-level category followed immediately by its sorted subcategories.
 */
export function sortCategoriesHierarchically<T extends CategoryRecordLike>(
  categories: ReadonlyArray<T>,
): Array<HierarchicalCategoryRow<T>> {
  const byId = new Map<string, T>(categories.map((c) => [c.id, c]));
  const childrenByParent = new Map<string, T[]>();

  for (const cat of categories) {
    if (cat.parentId && byId.has(cat.parentId)) {
      const list = childrenByParent.get(cat.parentId) ?? [];
      list.push(cat);
      childrenByParent.set(cat.parentId, list);
    }
  }

  for (const list of childrenByParent.values()) {
    list.sort(compareCategories);
  }

  const roots = categories
    .filter((c) => !c.parentId || !byId.has(c.parentId))
    .sort(compareCategories);

  const ordered: Array<HierarchicalCategoryRow<T>> = [];
  const visited = new Set<string>();

  for (const root of roots) {
    if (visited.has(root.id)) continue;
    visited.add(root.id);
    const children = childrenByParent.get(root.id) ?? [];
    ordered.push({
      category: root,
      depth: 0,
      parentName: null,
      parentIsActive: true,
      childCount: children.length,
    });
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      ordered.push({
        category: child,
        depth: 1,
        parentName: root.name,
        parentIsActive: root.isActive,
        childCount: (childrenByParent.get(child.id) ?? []).length,
      });
    }
  }

  // Fallback for any malformed cycle rows so nothing is silently hidden in admin
  for (const cat of categories) {
    if (visited.has(cat.id)) continue;
    const parent = cat.parentId ? byId.get(cat.parentId) : undefined;
    ordered.push({
      category: cat,
      depth: parent ? 1 : 0,
      parentName: parent?.name ?? null,
      parentIsActive: parent ? parent.isActive : true,
      childCount: (childrenByParent.get(cat.id) ?? []).length,
    });
  }

  return ordered;
}

/**
 * Formats categories for <select> inputs in Admin/Vendor editors & filters:
 * top-level categories show as "Fresh Produce", subcategories as "Fresh Produce › Drumsticks".
 */
export function formatHierarchicalCategoryOptions(
  categories: ReadonlyArray<CategoryRecordLike>,
  options?: { activeOnly?: boolean; preserveId?: string | null },
): Array<{ id: string; name: string }> {
  const ordered = sortCategoriesHierarchically(categories);
  const result: Array<{ id: string; name: string }> = [];

  for (const row of ordered) {
    const isEffectivelyActive = row.category.isActive && row.parentIsActive;
    const isPreserved = Boolean(options?.preserveId && row.category.id === options.preserveId);
    if (options?.activeOnly && !isEffectivelyActive && !isPreserved) continue;

    const baseName =
      row.depth === 1 && row.parentName
        ? `${row.parentName} › ${row.category.name}`
        : row.category.name;

    result.push({
      id: row.category.id,
      name: !isEffectivelyActive && isPreserved ? `${baseName} (Hidden)` : baseName,
    });
  }

  return result;
}

/**
 * Filters categories to those active and navigable on the public storefront:
 * a subcategory is hidden if either it or its parent is inactive.
 */
export function filterActiveNavigableCategories<T extends CategoryRecordLike>(
  categories: ReadonlyArray<T>,
): T[] {
  const byId = new Map<string, T>(categories.map((c) => [c.id, c]));
  return sortCategoriesHierarchically(categories)
    .filter((row) => {
      if (!row.category.isActive) return false;
      if (row.category.parentId) {
        const parent = byId.get(row.category.parentId);
        if (!parent || !parent.isActive) return false;
      }
      return true;
    })
    .map((row) => row.category);
}

/**
 * Returns the category ID plus all of its active child subcategory IDs (when matching a parent).
 */
export function resolveCategoryTreeIds(
  categories: ReadonlyArray<CategoryRecordLike>,
  target: string,
  by: 'id' | 'slug' = 'slug',
  options?: { activeOnly?: boolean },
): string[] {
  const match = categories.find((c) => (by === 'slug' ? c.slug === target : c.id === target));
  if (!match) return [];
  if (options?.activeOnly && !match.isActive) return [];

  const childIds = categories
    .filter((c) => c.parentId === match.id && (!options?.activeOnly || c.isActive))
    .map((c) => c.id);

  return [match.id, ...childIds];
}

/**
 * Computes storefront product counts per category slug, rolling subcategory counts up
 * into their parent category slug as well.
 */
export function computeCategoryProductCounts(
  products: ReadonlyArray<{ categorySlug: string; parentCategorySlug?: string | null }>,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const p of products) {
    counts[p.categorySlug] = (counts[p.categorySlug] ?? 0) + 1;
    if (p.parentCategorySlug && p.parentCategorySlug !== p.categorySlug) {
      counts[p.parentCategorySlug] = (counts[p.parentCategorySlug] ?? 0) + 1;
    }
  }
  return counts;
}

/**
 * Validates strict 2-level hierarchy rules when creating or updating a category.
 */
export function validateCategoryParentAssignment(input: {
  categoryId?: string | null;
  parentId: string | null;
  slug: string;
  allCategories: ReadonlyArray<Pick<CategoryRecordLike, 'id' | 'slug' | 'parentId'>>;
}): { ok: true } | { ok: false; code: string; message: string } {
  const normalizedSlug = input.slug.trim().toLowerCase();
  if (normalizedSlug === 'all') {
    return {
      ok: false,
      code: 'RESERVED_CATEGORY_SLUG',
      message: 'The web link "all" is reserved for the full catalog.',
    };
  }

  const dupSlug = input.allCategories.find(
    (c) => c.slug.toLowerCase() === normalizedSlug && c.id !== input.categoryId,
  );
  if (dupSlug) {
    return {
      ok: false,
      code: 'DUPLICATE_CATEGORY_SLUG',
      message: `Web link "/${normalizedSlug}" is already used by another category.`,
    };
  }

  if (!input.parentId) return { ok: true };

  if (input.categoryId && input.parentId === input.categoryId) {
    return {
      ok: false,
      code: 'CATEGORY_SELF_PARENT',
      message: 'A category cannot be its own parent.',
    };
  }

  const parent = input.allCategories.find((c) => c.id === input.parentId);
  if (!parent) {
    return {
      ok: false,
      code: 'PARENT_CATEGORY_NOT_FOUND',
      message: 'Selected parent category does not exist.',
    };
  }

  if (parent.parentId !== null) {
    return {
      ok: false,
      code: 'SUBCATEGORY_MAX_DEPTH',
      message: 'Subcategories can only be nested 1 level under a top-level category.',
    };
  }

  if (input.categoryId) {
    const hasChildren = input.allCategories.some((c) => c.parentId === input.categoryId);
    if (hasChildren) {
      return {
        ok: false,
        code: 'CATEGORY_HAS_CHILDREN',
        message: 'Detach or move this category’s subcategories before making it a subcategory.',
      };
    }
  }

  return { ok: true };
}
