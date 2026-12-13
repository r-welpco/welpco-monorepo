import { LayoutGrid } from "lucide-react";
import { ServiceSymbol, type ServiceSymbolName } from "@/components/service-symbol";

/**
 * Best-effort glyph per top-level category, matched on keywords of the English
 * name so new or renamed categories still get a sensible icon. The mobile app
 * uses the same rules.
 */
const ICON_RULES: ReadonlyArray<readonly [RegExp, ServiceSymbolName]> = [
  [/pet|dog|animal|aquarium/i, "paw"],
  [/learn|lesson|tutor|school/i, "book"],
  [/exterior|lawn|garden|snow|yard|outdoor/i, "leaf"],
  [/health|wellness|fitness|trainer/i, "apple"],
  [/event|hospitality|party|catering/i, "star"],
  [/clean|housekeep/i, "home"],
  [/home help|repair|assembly|handy|moving/i, "plug"],
  [/care|baby|child|elder/i, "heart"],
];

export function categoryIcon(englishName: string): ServiceSymbolName | null {
  for (const [pattern, icon] of ICON_RULES) {
    if (pattern.test(englishName)) return icon;
  }
  return null;
}

export function CategoryIcon({ name, size = 18 }: { name: string; size?: number }) {
  const icon = categoryIcon(name);
  return icon ? <ServiceSymbol name={icon} size={size} /> : <LayoutGrid size={size} aria-hidden />;
}
