import { createContext, use, useMemo } from "react";
import type { BookingSearch } from "@welpco/domain";
import type { Href } from "expo-router";

/**
 * Explore, search and the welper profile are shown both inside the signed-in
 * app and to guests. The screens are the same; only their routes differ.
 */
export type BrowseScope = "app" | "guest";

const BrowseScopeContext = createContext<BrowseScope>("app");

export const BrowseScopeProvider = BrowseScopeContext.Provider;

export function useBrowseScope(): BrowseScope {
  return use(BrowseScopeContext);
}

export interface BrowsePaths {
  home: Href;
  search: (params?: { categoryId?: string }) => Href;
  /** `distanceKm` is the distance the search result showed, carried along so the profile can show it too. */
  welper: (welperId: string, distanceKm?: number | null, search?: BookingSearch & { services?: string }) => Href;
}

export function browsePaths(scope: BrowseScope): BrowsePaths {
  const guest = scope === "guest";
  return {
    home: (guest ? "/guest" : "/explore") as Href,
    search: (params) =>
      ({ pathname: guest ? "/guest/search" : "/search", params: params?.categoryId ? { categoryId: params.categoryId } : {} }) as Href,
    welper: (welperId, distanceKm, search) =>
      ({
        pathname: guest ? "/guest/welper/[id]" : "/welper/[id]",
        params: { id: welperId, ...search, ...(typeof distanceKm === "number" ? { distanceKm: String(distanceKm) } : {}) },
      }) as Href,
  };
}

export function useBrowsePaths(): BrowsePaths {
  const scope = useBrowseScope();
  return useMemo(() => browsePaths(scope), [scope]);
}
