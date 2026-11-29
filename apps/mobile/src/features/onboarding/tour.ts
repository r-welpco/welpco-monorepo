import type { IconName } from "@welpco/ui-native";

export const TOUR_STEPS = ["find", "trust", "book", "start"] as const;
export type TourStep = (typeof TOUR_STEPS)[number];

/** Main glyph and the two small accents drawn around it. */
export const TOUR_ART: Record<TourStep, { icon: IconName; accents: [IconName, IconName] }> = {
  find: { icon: "location", accents: ["search", "navigate"] },
  trust: { icon: "shield-checkmark", accents: ["star", "chatbubble-ellipses"] },
  book: { icon: "calendar", accents: ["time", "card"] },
  start: { icon: "compass", accents: ["sparkles", "home"] },
};

export function isLastStep(index: number): boolean {
  return index >= TOUR_STEPS.length - 1;
}

/** The page a horizontal offset has settled on, clamped to the steps. */
export function pageForOffset(offsetX: number, pageWidth: number): number {
  if (pageWidth <= 0) return 0;
  return Math.min(TOUR_STEPS.length - 1, Math.max(0, Math.round(offsetX / pageWidth)));
}
