import { createElement } from "react";
import {
  Droplets,
  Dumbbell,
  GraduationCap,
  Hammer,
  Heart,
  LayoutGrid,
  Leaf,
  PawPrint,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

/**
 * Best-effort glyph per top-level category, matched on keywords of the English
 * name so new or renamed categories still get a sensible icon. The mobile app
 * uses the same rules.
 */
const ICON_RULES: ReadonlyArray<readonly [RegExp, LucideIcon]> = [
  [/pet|dog|animal|aquarium/i, PawPrint],
  [/learn|lesson|tutor|school/i, GraduationCap],
  [/exterior|lawn|garden|snow|yard|outdoor/i, Leaf],
  [/health|wellness|fitness|trainer/i, Dumbbell],
  [/event|hospitality|party|catering/i, Sparkles],
  [/clean|housekeep/i, Droplets],
  [/home help|repair|assembly|handy|moving/i, Hammer],
  [/care|baby|child|elder/i, Heart],
];

export function categoryIcon(englishName: string): LucideIcon {
  for (const [pattern, icon] of ICON_RULES) {
    if (pattern.test(englishName)) return icon;
  }
  return LayoutGrid;
}

export function CategoryIcon({ name, size = 18 }: { name: string; size?: number }) {
  return createElement(categoryIcon(name), { size, strokeWidth: 1.9, "aria-hidden": true });
}
