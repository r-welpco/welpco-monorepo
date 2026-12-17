import { useCallback } from "react";
import { useLocale, useMessages } from "use-intl";
import { categoryKind, type CategoryKind, localizeCategoryOptionLabel } from "@welpco/domain";
import type { IconName } from "@welpco/ui-native";

/** English taxonomy name → localized label (`auth.register.categoryNames`). */
export type CategoryNameMap = Readonly<Record<string, string>>;

/**
 * Port of web `lib/i18n/category-display-name.ts`: the BFF sends English
 * category names; English shows them as-is, other locales look them up and
 * fall back to the English name when a category has no translation yet.
 */
export function localizeCategoryName(englishName: string, locale: string, map: CategoryNameMap): string {
  if (locale === "en") return englishName;
  return map[englishName] ?? englishName;
}

/** Localizes a flat name or a composite "Parent · Sub" label. */
export function localizeCategoryLabel(name: string, locale: string, map: CategoryNameMap): string {
  return localizeCategoryOptionLabel((part) => localizeCategoryName(part, locale, map), name);
}

/** `(englishName) => localized` for the current locale. Handles "Parent · Sub" labels too. */
export function useCategoryDisplayName(): (englishName: string) => string {
  const locale = useLocale();
  const map = useMessages().auth.register.categoryNames as CategoryNameMap;
  return useCallback((name: string) => localizeCategoryLabel(name, locale, map), [locale, map]);
}

const icons: Record<CategoryKind, IconName> = {
  pets: "paw-outline",
  learning: "school-outline",
  outdoors: "leaf-outline",
  wellness: "fitness-outline",
  events: "sparkles-outline",
  cleaning: "water-outline",
  home: "hammer-outline",
  care: "heart-outline",
  other: "grid-outline",
};

export function categoryIcon(englishName: string): IconName {
  return icons[categoryKind(englishName)];
}
