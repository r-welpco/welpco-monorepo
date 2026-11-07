/** Separator used by web's composite "Parent · Sub" category labels. */
export const OFFERING_LABEL_SEPARATOR = ' · ';

export interface OfferingLabelCategory {
  name: string;
  /** Parent category name when this category is itself a subcategory. */
  parentName: string | null;
}

/**
 * English label for a service offering, for booking lists and detail.
 *
 * - The offering's category is a subcategory → "Parent · Category".
 * - Otherwise, the offering lists exactly one subcategory that resolves →
 *   "Category · Subcategory".
 * - Otherwise → "Category".
 * - Category unknown → null.
 *
 * Bookings don't persist which subcategory the customer picked, so an
 * offering with several subcategories is labelled by its category alone.
 */
export function buildOfferingLabel(
  offering: { serviceCategoryId: string; subcategoryIds?: string[] | null },
  categoriesById: Map<string, OfferingLabelCategory>,
): string | null {
  const category = categoriesById.get(offering.serviceCategoryId);
  const categoryName = category?.name?.trim();
  if (!categoryName) return null;

  const parentName = category?.parentName?.trim();
  if (parentName) {
    return `${parentName}${OFFERING_LABEL_SEPARATOR}${categoryName}`;
  }

  const subcategoryIds = Array.isArray(offering.subcategoryIds) ? offering.subcategoryIds : [];
  if (subcategoryIds.length === 1) {
    const subName = categoriesById.get(subcategoryIds[0])?.name?.trim();
    if (subName && subName !== categoryName) {
      return `${categoryName}${OFFERING_LABEL_SEPARATOR}${subName}`;
    }
  }

  return categoryName;
}
