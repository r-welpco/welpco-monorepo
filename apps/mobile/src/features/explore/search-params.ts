import { ApiClientError, type SearchServicesParams, type SearchServicesResponse } from "@welpco/api-client";
import { SEARCH_COUNTRY_CODE, type SearchLocation } from "./location-store";

/** Results per page, same as web dashboard search. */
export const SEARCH_PAGE_SIZE = 12;

export type SearchSort = NonNullable<SearchServicesParams["sort"]>;
export const SEARCH_SORTS: readonly SearchSort[] = ["relevance", "price", "distance"];

export type MinRating = 4 | 4.5 | 5;
export const MIN_RATINGS: readonly MinRating[] = [4, 4.5, 5];

/** Hourly price presets (customer rate, CAD). `max` is inclusive; a missing bound is open. */
export const PRICE_PRESETS = [
  { id: "any" },
  { id: "under30", max: 30 },
  { id: "30to50", min: 30, max: 50 },
  { id: "50to80", min: 50, max: 80 },
  { id: "80plus", min: 80 },
] as const satisfies ReadonlyArray<{ id: string; min?: number; max?: number }>;

export type PricePresetId = (typeof PRICE_PRESETS)[number]["id"];

export interface SearchFilters {
  price: PricePresetId;
  minRating: MinRating | null;
  verifiedOnly: boolean;
  /** `YYYY-MM-DD`, or null for any day. */
  date: string | null;
  /** `HH:mm` window on that date; only sent when both ends are set. */
  startTime: string | null;
  endTime: string | null;
  sort: SearchSort;
}

export const DEFAULT_FILTERS: SearchFilters = {
  price: "any",
  minRating: null,
  verifiedOnly: false,
  date: null,
  startTime: null,
  endTime: null,
  sort: "relevance",
};

/** Filters in the Filters sheet that narrow results (sort only reorders, so it isn't counted). */
export function countActiveFilters(filters: SearchFilters): number {
  return (
    (filters.price !== "any" ? 1 : 0) +
    (filters.minRating != null ? 1 : 0) +
    (filters.verifiedOnly ? 1 : 0) +
    (filters.date ? 1 : 0)
  );
}

export type AppliedFilter = "date" | "price" | "minRating" | "verifiedOnly";

/** The narrowing filters that are on, in the order their chips are shown. */
export function appliedFilters(filters: SearchFilters): AppliedFilter[] {
  const applied: AppliedFilter[] = [];
  if (filters.date) applied.push("date");
  if (filters.price !== "any") applied.push("price");
  if (filters.minRating != null) applied.push("minRating");
  if (filters.verifiedOnly) applied.push("verifiedOnly");
  return applied;
}

/** Filters with one of them back at its default (the date takes its time window with it). */
export function withoutFilter(filters: SearchFilters, filter: AppliedFilter): SearchFilters {
  switch (filter) {
    case "date":
      return { ...filters, date: null, startTime: null, endTime: null };
    case "price":
      return { ...filters, price: DEFAULT_FILTERS.price };
    case "minRating":
      return { ...filters, minRating: null };
    case "verifiedOnly":
      return { ...filters, verifiedOnly: false };
  }
}

export type TimeWindowError = "incomplete" | "order";

/** A time window needs both ends, in order. Null when there's nothing to fix. */
export function timeWindowError(filters: Pick<SearchFilters, "startTime" | "endTime">): TimeWindowError | null {
  const { startTime, endTime } = filters;
  if (!startTime && !endTime) return null;
  if (!startTime || !endTime) return "incomplete";
  return endTime > startTime ? null : "order";
}

export function priceBounds(id: PricePresetId): { min?: number; max?: number } {
  const preset = PRICE_PRESETS.find((p) => p.id === id);
  if (!preset) return {};
  return {
    min: "min" in preset ? preset.min : undefined,
    max: "max" in preset ? preset.max : undefined,
  };
}

/** Search params without paging. Null when there's no search centre yet (the BFF requires one). */
export type SearchQueryParams = Omit<SearchServicesParams, "page">;

export function buildSearchParams(input: {
  location: SearchLocation | null;
  q?: string | null;
  categoryId?: string | null;
  filters: SearchFilters;
}): SearchQueryParams | null {
  const { location, filters } = input;
  if (!location) return null;
  const centre: Partial<SearchServicesParams> =
    location.source === "postal"
      ? { postalCode: location.postalCode, countryCode: SEARCH_COUNTRY_CODE }
      : { latitude: location.latitude, longitude: location.longitude };
  const { min, max } = priceBounds(filters.price);
  const q = input.q?.trim();
  const params: SearchQueryParams = {
    ...centre,
    q: q || undefined,
    categoryId: input.categoryId || undefined,
    minPrice: min,
    maxPrice: max,
    minRating: filters.minRating ?? undefined,
    verifiedOnly: filters.verifiedOnly || undefined,
    ...(filters.date
      ? {
          date: filters.date,
          ...(filters.startTime && filters.endTime && timeWindowError(filters) === null
            ? { startTime: filters.startTime, endTime: filters.endTime }
            : {}),
        }
      : {}),
    sort: filters.sort,
    limit: SEARCH_PAGE_SIZE,
  };
  // Drop undefined keys so the query key is stable and readable.
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)) as SearchQueryParams;
}

/** Next page number for `useInfiniteQuery`, or undefined after the last page. */
export function nextSearchPage(last: SearchServicesResponse): number | undefined {
  const limit = last.limit || SEARCH_PAGE_SIZE;
  if (last.items.length === 0) return undefined;
  return last.page * limit < last.total ? last.page + 1 : undefined;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Reads `/search?q=…&categoryId=…` route params. */
export function parseSearchRouteParams(params: { q?: string | string[]; categoryId?: string | string[] }): {
  q: string;
  categoryId: string | null;
} {
  const q = firstParam(params.q)?.trim() ?? "";
  const categoryId = firstParam(params.categoryId)?.trim() || null;
  return { q: q.slice(0, 200), categoryId };
}

/**
 * The BFF answers a postal code it can't geocode with 400, or 503
 * GEOCODING_API_DISABLED when the geocoder is off. Both mean "try another
 * postal code or your location", but only when searching by postal code.
 */
export function isPostalCodeError(error: unknown, location: SearchLocation | null): boolean {
  if (location?.source !== "postal" || !(error instanceof ApiClientError)) return false;
  return error.statusCode === 400 || (error.statusCode === 503 && error.code === "GEOCODING_API_DISABLED");
}
