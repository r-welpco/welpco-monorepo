/**
 * Customer bookings: list, detail, cancel, review and dispute (D7).
 * Every mutation refreshes the same set of keys so the tab, the detail
 * screen and the modals never disagree.
 */
import { useMutation, useQueries, useQuery, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import {
  cancelBooking,
  getBookingById,
  getBookings,
  getServiceQuestions,
  type BookingItem,
  type BookingListResponse,
} from "@welpco/api-client/services/booking-service";
import {
  createBookingReview,
  getBookingReviewOrNull,
  updateBookingReview,
  type CreateReviewParams,
} from "@welpco/api-client/services/review-service";
import {
  createDispute,
  getBookingDisputeOrNull,
  type CreateDisputeParams,
  respondToDispute,
  type RespondToDisputeParams,
} from "@welpco/api-client/services/dispute-service";
import { getPublicWelperProfile } from "@welpco/api-client/services/service-discovery.service";
import { useAuth } from "@/auth/auth-context";
import { shouldPollBooking } from "@/features/bookings/status";
import { queryKeys } from "./keys";

/** Page size for the bookings tab. */
export const BOOKINGS_PAGE_SIZE = 20;
/** Detail refresh while waiting on the welper or the card hold (no push until Phase 4). */
export const BOOKING_POLL_MS = 30_000;

/** Keys local to bookings (shared ones live in ./keys). */
export const bookingKeys = {
  list: () => queryKeys.bookings({ view: "customerTab", limit: BOOKINGS_PAGE_SIZE }),
  /** Welper's public profile, used only for the offering's question categories. */
  welperOfferings: (welperId: string) => ["bookingWelperOfferings", welperId] as const,
};

/** Statuses where a dispute may exist or be filed (web `disputableStatuses` + disputed). */
const DISPUTE_STATUSES = new Set(["in_progress", "completed", "payment_released", "no_show", "disputed"]);

type QueryClient = ReturnType<typeof useQueryClient>;

/** Refreshes everything that shows this booking. */
export function invalidateBooking(queryClient: QueryClient, bookingId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.bookingsRoot }),
    queryClient.invalidateQueries({ queryKey: queryKeys.booking(bookingId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.bookingReview(bookingId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.bookingDispute(bookingId) }),
    // A visit that changed (accepted, declined, skipped) changes its recurring booking too.
    queryClient.invalidateQueries({ queryKey: queryKeys.bookingSeriesRoot }),
  ]);
}

function useIsCustomer() {
  const { mode } = useAuth();
  return mode === "customer";
}

/** The customer's bookings, active visits first, 20 per page. */
export function useBookingsInfinite() {
  const isCustomer = useIsCustomer();
  return useInfiniteQuery({
    queryKey: bookingKeys.list(),
    queryFn: ({ pageParam }) => getBookings({ order: "visit", page: pageParam, limit: BOOKINGS_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last: BookingListResponse) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: isCustomer,
  });
}

/** One booking. With `poll`, refetches every 30 s while it's pending or the hold isn't placed. */
export function useBooking(bookingId: string | undefined, options: { poll?: boolean } = {}) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.booking(bookingId ?? ""),
    queryFn: () => getBookingById(bookingId ?? ""),
    enabled: !!bookingId,
    refetchInterval: options.poll
      ? (query) => (query.state.data?.reschedule || shouldPollBooking(query.state.data as BookingItem | undefined) ? BOOKING_POLL_MS : false)
      : false,
    // Seed from the list so detail opens instantly; the detail fetch fills in the rest.
    placeholderData: () => {
      if (!bookingId) return undefined;
      const pages = queryClient.getQueriesData<{ pages: BookingListResponse[] }>({ queryKey: queryKeys.bookingsRoot });
      for (const [, data] of pages) {
        const hit = data?.pages?.flatMap((p) => p.data).find((b) => b.id === bookingId);
        if (hit) return hit;
      }
      return undefined;
    },
  });
}

export interface CancelBookingInput {
  reason?: string;
}

export function useCancelBooking(bookingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reason }: CancelBookingInput) =>
      // The BFF uses the offset only when the booking has no time zone.
      cancelBooking(bookingId, reason?.trim() || undefined, -new Date().getTimezoneOffset()),
    onSuccess: (booking) => {
      queryClient.setQueryData(queryKeys.booking(bookingId), (old: BookingItem | undefined) =>
        old ? { ...old, ...booking } : booking,
      );
      return invalidateBooking(queryClient, bookingId);
    },
  });
}

/** The customer's review of this booking, or null. Only fetched once reviews are open. */
export function useBookingReview(bookingId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.bookingReview(bookingId),
    queryFn: () => getBookingReviewOrNull(bookingId),
    enabled: enabled && !!bookingId,
  });
}

/** Creates the review, or updates it when one exists (one per reviewer). */
export function useSaveReview(bookingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ params, existing }: { params: CreateReviewParams; existing: boolean }) =>
      existing ? updateBookingReview(bookingId, params) : createBookingReview(bookingId, params),
    onSuccess: (review) => {
      queryClient.setQueryData(queryKeys.bookingReview(bookingId), review);
      return invalidateBooking(queryClient, bookingId);
    },
  });
}

/** Whether this booking's status can carry a dispute (so detail only asks when it matters). */
export function canHaveDispute(status: string | undefined): boolean {
  return !!status && DISPUTE_STATUSES.has(status);
}

/** The problem report filed on this booking, or null. */
export function useBookingDispute(bookingId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.bookingDispute(bookingId),
    queryFn: () => getBookingDisputeOrNull(bookingId),
    enabled: enabled && !!bookingId,
  });
}

export function useCreateDispute(bookingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: CreateDisputeParams) => createDispute(bookingId, params),
    onSuccess: (dispute) => {
      queryClient.setQueryData(queryKeys.bookingDispute(bookingId), dispute);
      return invalidateBooking(queryClient, bookingId);
    },
  });
}

/** The other person on the booking sends their side of the report (once). */
export function useRespondToDispute(bookingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ disputeId, params }: { disputeId: string; params: RespondToDisputeParams }) =>
      respondToDispute(disputeId, params),
    onSuccess: (dispute) => {
      queryClient.setQueryData(queryKeys.bookingDispute(bookingId), dispute);
    },
  });
}

/**
 * Service questions for the booking's offering (its category and
 * subcategories), so answers show their real labels. Empty until loaded;
 * failures just leave the generic labels.
 */
export function useBookingQuestions(booking: Pick<BookingItem, "welperId" | "serviceOfferingId" | "answers"> | undefined) {
  const hasAnswers = !!booking && Object.keys(booking.answers ?? {}).length > 0;
  const welper = useQuery({
    queryKey: bookingKeys.welperOfferings(booking?.welperId ?? ""),
    queryFn: () => getPublicWelperProfile(booking?.welperId ?? ""),
    enabled: hasAnswers,
    staleTime: 10 * 60_000,
  });
  const offering = welper.data?.serviceOfferings?.find((o) => o.id === booking?.serviceOfferingId);
  const categoryIds = offering
    ? [...new Set([offering.serviceCategoryId, ...(offering.subcategoryIds ?? []), ...(offering.subcategories ?? []).map((s) => s.id)])]
    : [];
  const questions = useQueries({
    queries: categoryIds.map((id) => ({
      queryKey: queryKeys.serviceQuestions(id),
      queryFn: () => getServiceQuestions(id),
      staleTime: 10 * 60_000,
    })),
  });
  return questions.flatMap((q) => q.data ?? []);
}
