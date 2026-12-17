/**
 * Transform flat category list into hierarchical options for display.
 * Optimized for performance - single pass through the data.
 * 
 * @param categories - Flat list of categories with id, name, parentId
 * @returns Array of options with parents followed by their children
 */
export function transformCategoriesToOptions(
  categories: Array<{ id: string; name: string; parentId?: string | null }> | null | undefined
): Array<{ id: string; name: string }> {
  if (!categories || !Array.isArray(categories)) return [];
  
  // Build a map for quick lookup and separate roots from children
  const categoryMap = new Map<string, { id: string; name: string; parentId?: string | null }>();
  const roots: typeof categories = [];
  const childrenByParent = new Map<string, typeof categories>();
  
  for (const cat of categories) {
    categoryMap.set(cat.id, cat);
    
    if (!cat.parentId) {
      roots.push(cat);
    } else {
      const siblings = childrenByParent.get(cat.parentId) || [];
      siblings.push(cat);
      childrenByParent.set(cat.parentId, siblings);
    }
  }
  
  // Build the final options array: each root followed by its children
  const options: Array<{ id: string; name: string }> = [];
  
  for (const root of roots) {
    options.push({ id: root.id, name: root.name });
    
    const children = childrenByParent.get(root.id);
    if (children) {
      for (const child of children) {
        options.push({
          id: child.id,
          name: `${root.name} · ${child.name}`,
        });
      }
    }
  }
  
  return options;
}

const CATEGORY_OPTION_SEP = " · ";

/** Localize a flat or composite ("Parent · Sub") category option label. */
export function localizeCategoryOptionLabel(
  displayName: (englishName: string) => string,
  optionName: string,
): string {
  if (!optionName.includes(CATEGORY_OPTION_SEP)) {
    return displayName(optionName);
  }
  const [parent, child] = optionName.split(CATEGORY_OPTION_SEP).map((part) => part.trim());
  return `${displayName(parent)}${CATEGORY_OPTION_SEP}${displayName(child)}`;
}

/** Localized service offering line (subcategory · parent or single category). */
export function formatOfferingCategoryLabel(
  offering: { categoryName: string; parentCategoryName?: string | null; subcategories?: readonly { name: string }[] | null },
  displayName: (englishName: string) => string,
  localizedType?: string | null,
): string {
  // Multi-type offerings sometimes use their first type as the category name.
  // Never describe a grooming request as a dog walk.
  const types = offering.subcategories;
  if (types && types.length > 1) {
    const group = offering.parentCategoryName ||
      (types.some((type) => type.name === offering.categoryName) ? null : offering.categoryName);
    const label = group && displayName(group);
    return localizedType
      ? [...new Set([localizedType, label].filter(Boolean))].join(CATEGORY_OPTION_SEP)
      : label || types.map((type) => displayName(type.name)).join(CATEGORY_OPTION_SEP);
  }
  const parts = [displayName(offering.categoryName)];
  if (offering.parentCategoryName) parts.push(displayName(offering.parentCategoryName));
  if (localizedType && !parts.includes(localizedType)) parts.push(localizedType);
  return parts.join(CATEGORY_OPTION_SEP);
}

/** Apply taxonomy display names to sidebar/select category options. */
export function localizeCategoryOptions(
  options: Array<{ id: string; name: string }>,
  displayName: (englishName: string) => string,
): Array<{ id: string; name: string }> {
  return options.map((option) => ({
    id: option.id,
    name: localizeCategoryOptionLabel(displayName, option.name),
  }));
}

/**
 * Validate if a categoryId exists in the category options.
 * 
 * @param categoryId - The category ID to validate
 * @param categoryOptions - List of valid category options
 * @returns The categoryId if valid, undefined otherwise
 */
export function validateCategoryId(
  categoryId: string | undefined,
  categoryOptions: Array<{ id: string }> | undefined
): string | undefined {
  if (!categoryId) return undefined;
  if (!categoryOptions || categoryOptions.length === 0) return categoryId;
  
  const found = categoryId.split(",").every((id) => categoryOptions.some((c) => c.id === id));
  return found ? categoryId : undefined;
}

/** Classify the English taxonomy before localization. Each client supplies its own artwork. */
const CATEGORY_RULES = [
  [/pet|dog|animal|aquarium/i, "pets"],
  [/learn|lesson|tutor|school/i, "learning"],
  [/exterior|lawn|garden|snow|yard|outdoor/i, "outdoors"],
  [/health|wellness|fitness|trainer/i, "wellness"],
  [/event|hospitality|party|catering/i, "events"],
  [/clean|housekeep/i, "cleaning"],
  [/home help|repair|assembly|handy|moving/i, "home"],
  [/care|baby|child|elder/i, "care"],
] as const;

export type CategoryKind = (typeof CATEGORY_RULES)[number][1] | "other";

export function categoryKind(name: string): CategoryKind {
  const root = name.split("·", 1)[0];
  return CATEGORY_RULES.find(([pattern]) => pattern.test(root))?.[1] ?? "other";
}

type SearchCategory = { id: string; name: string; parentId?: string | null };

/** One family or an OR selection of sibling services, shared by web and native. */
export function serviceSelection(catalog: readonly SearchCategory[] = [], value?: string | null) {
  const ids = new Set(value?.split(","));
  const first = catalog.find((item) => ids.has(item.id));
  const parent = first?.parentId ? catalog.find((item) => item.id === first.parentId) : first;
  const children = parent ? catalog.filter((item) => item.parentId === parent.id) : [];
  const selected = children.filter((item) => ids.has(item.id));
  const scope = selected.length ? selected : parent ? [parent, ...children] : [];
  return {
    parent, children, selected,
    scope: scope.map((item) => item.id).join(",") || undefined,
    toggle(id: string) {
      return children.filter((item) => ids.has(item.id) !== (item.id === id))
        .map((item) => item.id).join(",") || parent?.id;
    },
  };
}

/** Narrow a copy for display only. Booking still validates the original offering. */
export function matchingOfferings<T extends {
  serviceCategoryId: string;
  categoryName: string;
  hourlyRate: number;
  subcategories?: Array<{ id: string; name: string }> | null;
}>(offerings: T[], scope?: string): T[] {
  if (!scope) return offerings;
  const ids = new Set(scope.split(","));
  return offerings.flatMap((offering): T[] => {
    if (!offering.subcategories?.length) return ids.has(offering.serviceCategoryId) ? [offering] : [];
    const types = offering.subcategories.filter((type) => ids.has(type.id));
    if (!types.length) return [];
    return [{
      ...offering,
      categoryName: types.length === 1 ? types[0]!.name : offering.categoryName,
      subcategoryIds: types.map((type) => type.id),
      subcategories: types,
    }];
  }).sort((a, b) => a.hourlyRate - b.hourlyRate);
}
