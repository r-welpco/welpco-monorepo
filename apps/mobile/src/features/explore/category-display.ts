import { useCallback } from "react";
import { useLocale, useMessages } from "use-intl";
import { localizeCategoryOptionLabel } from "@welpco/domain";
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

/**
 * Best-effort glyph per top-level category, matched on keywords of the
 * English name so new or renamed categories still get a sensible icon.
 */
const ICON_RULES: ReadonlyArray<readonly [RegExp, IconName]> = [
  [/pet|dog|animal|aquarium/i, "paw-outline"],
  [/learn|lesson|tutor|school/i, "school-outline"],
  [/exterior|lawn|garden|snow|yard|outdoor/i, "leaf-outline"],
  [/health|wellness|fitness|trainer/i, "fitness-outline"],
  [/event|hospitality|party|catering/i, "sparkles-outline"],
  [/clean|housekeep/i, "water-outline"],
  [/home help|repair|assembly|handy|moving/i, "hammer-outline"],
  [/care|baby|child|elder/i, "heart-outline"],
];

export function categoryIcon(englishName: string): IconName {
  for (const [pattern, icon] of ICON_RULES) {
    if (pattern.test(englishName)) return icon;
  }
  return "grid-outline";
}
