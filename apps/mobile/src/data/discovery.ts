import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ApiClientError, apiClient } from "@welpco/api-client";
import { getBookings, type BookingListParams } from "@welpco/api-client/services/booking-service";
import {
  getDiscoveryCategories,
  getPublicWelperProfile,
  getPublicWelperReviews,
  searchServices,
} from "@welpco/api-client/services/service-discovery.service";
import { useAuth } from "@/auth/auth-context";
import { useNow } from "@/features/jobs/use-now";
import { pickNextUpcomingBooking } from "@/features/explore/next-booking";
import { nextSearchPage, type SearchQueryParams } from "@/features/explore/search-params";
import { queryKeys } from "./keys";

/**
 * Discovery data (docs/mobile-phase-2-plan.md, 2b): categories, search,
 * public welper profiles and reviews. Stale times match web
 * (apps/web/lib/hooks/use-service-discovery.ts).
 */
const MINUTE = 60_000;

export type DiscoveryCategory = Awaited<ReturnType<typeof getDiscoveryCategories>>[number];

/** Infinite search pages share the `searchServices` prefix but not web's single-page cache entry. */
export const searchInfiniteKey = (params: SearchQueryParams | null) =>
  [...queryKeys.search(params ?? {}), "infinite"] as const;

/** Same list request as web's dashboard, so the bookings tab can share the cache entry. */
const NEXT_BOOKING_PARAMS: BookingListParams = { role: "customer", group: "upcoming", order: "visit", page: 1, limit: 50 };

function isNotFound(error: unknown): boolean {
  return error instanceof ApiClientError && error.statusCode === 404;
}

/** Public category tree (flat list with `parentId`), ordered by `displayOrder`. */
export function useDiscoveryCategories() {
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: async () => {
      const list = await getDiscoveryCategories(false);
      return [...list].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
    },
    staleTime: 10 * MINUTE,
  });
}

/** Paged welper search; disabled until there is a search centre (`params` null). */
export function useSearchWelpers(params: SearchQueryParams | null) {
  return useInfiniteQuery({
    queryKey: searchInfiniteKey(params),
    queryFn: ({ pageParam }) => searchServices({ ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: nextSearchPage,
    enabled: params !== null,
    staleTime: 2 * MINUTE,
    // Never open a previous service's card with the new service selection.
    placeholderData: (previous, query) =>
      (query?.queryKey[1] as SearchQueryParams | undefined)?.categoryId === params?.categoryId
        ? previous : undefined,
    // A bad postal code (400) won't fix itself on retry.
    retry: (count, error) =>
      !(error instanceof ApiClientError && (error.statusCode === 400 || error.statusCode === 503)) && count < 2,
  });
}

/** Public profile with offerings, weekly hours, trust signals and work photos. */
export function usePublicWelper(welperId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.welper(welperId ?? ""),
    queryFn: () => getPublicWelperProfile(welperId ?? ""),
    enabled: !!welperId,
    staleTime: 5 * MINUTE,
    retry: (count, error) => !isNotFound(error) && count < 2,
  });
}

/** Most recent reviews about a welper. Public: guests can read them too. */
export function useWelperReviews(welperId: string | undefined, limit = 5) {
  return useQuery({
    queryKey: [...queryKeys.welperReviews(welperId ?? ""), { limit }] as const,
    queryFn: () => getPublicWelperReviews(welperId ?? "", { page: 1, limit }),
    enabled: !!welperId,
    staleTime: 5 * MINUTE,
  });
}

/** The customer's next booking (in progress, or the earliest one still ahead), or null. */
export function useNextUpcomingBooking() {
  const now = useNow(30_000);
  const { mode } = useAuth();
  return useQuery({
    queryKey: queryKeys.bookings(NEXT_BOOKING_PARAMS),
    queryFn: () => getBookings(NEXT_BOOKING_PARAMS),
    select: (response) => pickNextUpcomingBooking(response.data, new Date(now)),
    enabled: mode === "customer",
  });
}

/**
 * Counts a profile view (SHARE-005). Fire-and-forget: analytics must never
 * break the screen, so every failure is swallowed.
 */
export function pingWelperProfileView(welperId: string, src = "direct"): void {
  try {
    void apiClient
      .post(`/api/search/welpers/${encodeURIComponent(welperId)}/view`, { src }, { skipAuth: true })
      .catch(() => undefined);
  } catch {
    // Never let tracking break the page.
  }
}
