/**
 * Welper jobs: requests, jobs list, detail, customer trust card and the job
 * actions (accept, decline, check in, cancel, finish). Phase 3.
 *
 * Keys sit under the same `["bookings", …]` / `["booking", id]` roots as the
 * customer side (D7), so every mutation refreshes lists, Today and detail
 * alike. The cache is cleared on a mode switch (W-D2), so customer and Welper
 * lists never mix.
 */
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  acceptBooking,
  cancelBooking,
  checkInBooking,
  declineBooking,
  getBookingById,
  getBookings,
  getServiceReceiptDraft,
  submitServiceReceipt,
  type BookingItem,
  type BookingListResponse,
  type BookingStatus,
  type SubmitServiceReceiptParams,
} from "@welpco/api-client/services/booking-service";
import { getCustomerPublicSummary } from "@welpco/api-client/services/customer-summary.service";
import { useAuth } from "@/auth/auth-context";
import { invalidateBooking } from "@/data/bookings";
import { shouldPollJob } from "@/features/jobs/next-step";
import { queryKeys } from "./keys";

/** Page size for the Jobs tab. */
export const JOBS_PAGE_SIZE = 30;
/** Pending requests are fetched in one page (BFF maximum). */
export const REQUESTS_LIMIT = 100;
/** Requests refresh while the tab is focused (no push until Phase 4). */
export const REQUESTS_POLL_MS = 60_000;
/** Job detail refresh while it can still change (pending, accepted, in progress). */
export const JOB_POLL_MS = 30_000;

export interface WelperJobsParams {
  status?: BookingStatus;
}

export type ReceiptTimes = { billingCheckInAt: string; billingCheckOutAt: string };

export const jobKeys = {
  list: (params: WelperJobsParams = {}) => queryKeys.bookings({ view: "welperJobs", limit: JOBS_PAGE_SIZE, ...params }),
  requests: () => queryKeys.bookings({ view: "welperRequests", status: "pending", limit: REQUESTS_LIMIT }),
  /** Same key as web's `customerSummaryQueryKey`. */
  customerSummary: (customerId: string) => ["customerPublicSummary", customerId] as const,
  /** Under `["booking", id]`, so detail invalidation refreshes it too (web uses the same prefix). */
  receiptDraft: (bookingId: string, times: ReceiptTimes | null) =>
    [...queryKeys.booking(bookingId), "service-receipt-draft", times] as const,
};

type QueryClient = ReturnType<typeof useQueryClient>;

function useIsWelperMode() {
  const { mode, account } = useAuth();
  return mode === "welper" && account?.accountType === "Welper";
}

/** Merges a bare mutation response into the cached detail, then refetches everything that shows it. */
function applyBooking(queryClient: QueryClient, bookingId: string, booking?: Partial<BookingItem>) {
  if (booking) {
    queryClient.setQueryData(queryKeys.booking(bookingId), (old: BookingItem | undefined) =>
      old ? { ...old, ...booking } : (booking as BookingItem),
    );
  }
  return invalidateBooking(queryClient, bookingId);
}

/** Rows of any cached list under `["bookings"]`: a single page or an infinite query's pages. */
function listRows(data: unknown): BookingItem[] {
  if (!data || typeof data !== "object") return [];
  const record = data as { pages?: unknown; data?: unknown };
  if (Array.isArray(record.pages)) {
    return (record.pages as Array<{ data?: unknown }>).flatMap((p) => (Array.isArray(p?.data) ? (p.data as BookingItem[]) : []));
  }
  return Array.isArray(record.data) ? (record.data as BookingItem[]) : [];
}

/** The Welper's jobs, live visits first, paged. Screens group them (features/jobs/grouping). */
export function useWelperJobsInfinite(params: WelperJobsParams = {}) {
  const enabled = useIsWelperMode();
  return useInfiniteQuery({
    queryKey: jobKeys.list(params),
    queryFn: ({ pageParam }) => getBookings({ order: "visit", ...params, page: pageParam, limit: JOBS_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last: BookingListResponse) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled,
  });
}

/** Pending requests (one page). With `poll`, refreshes every 60 s; pass the screen's focus. */
export function usePendingRequests(options: { poll?: boolean } = {}) {
  const enabled = useIsWelperMode();
  return useQuery({
    queryKey: jobKeys.requests(),
    queryFn: () => getBookings({ order: "visit", status: "pending", page: 1, limit: REQUESTS_LIMIT }),
    enabled,
    refetchInterval: options.poll ? REQUESTS_POLL_MS : false,
  });
}

/** One job. With `poll`, refetches every 30 s while pending, accepted or in progress. */
export function useJob(bookingId: string | undefined, options: { poll?: boolean } = {}) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.booking(bookingId ?? ""),
    queryFn: () => getBookingById(bookingId ?? ""),
    enabled: !!bookingId,
    refetchInterval: options.poll
      ? (query) => (shouldPollJob(query.state.data as BookingItem | undefined) ? JOB_POLL_MS : false)
      : false,
    // Seed from the requests or jobs list so detail opens instantly.
    placeholderData: () => {
      if (!bookingId) return undefined;
      for (const [, data] of queryClient.getQueriesData<unknown>({ queryKey: queryKeys.bookingsRoot })) {
        const hit = listRows(data).find((b) => b.id === bookingId);
        if (hit) return hit;
      }
      return undefined;
    },
  });
}

/** Customer trust card: rating, completed bookings, member since (Welper only). */
export function useCustomerSummary(customerId: string | undefined) {
  return useQuery({
    queryKey: jobKeys.customerSummary(customerId ?? ""),
    queryFn: () => getCustomerPublicSummary(customerId ?? ""),
    enabled: !!customerId,
    staleTime: 5 * 60_000,
  });
}

/** Removes a request from the cached requests list; returns a rollback. */
function removeRequestOptimistically(queryClient: QueryClient, bookingId: string) {
  const key = jobKeys.requests();
  const previous = queryClient.getQueryData<BookingListResponse>(key);
  if (previous) {
    queryClient.setQueryData<BookingListResponse>(key, {
      ...previous,
      data: previous.data.filter((b) => b.id !== bookingId),
      total: Math.max(0, previous.total - 1),
    });
  }
  return () => {
    if (previous) queryClient.setQueryData(key, previous);
  };
}

interface OptimisticContext {
  rollback: () => void;
}

/** Accept a request. The row leaves Requests right away and comes back if the BFF says no. */
export function useAcceptJob() {
  const queryClient = useQueryClient();
  return useMutation<BookingItem, Error, string, OptimisticContext>({
    mutationFn: (bookingId) => acceptBooking(bookingId),
    onMutate: async (bookingId) => {
      await queryClient.cancelQueries({ queryKey: jobKeys.requests() });
      return { rollback: removeRequestOptimistically(queryClient, bookingId) };
    },
    onError: (_error, _bookingId, context) => context?.rollback(),
    onSuccess: (booking, bookingId) => applyBooking(queryClient, bookingId, booking),
    // A failed accept may still have changed the hold state; refresh either way.
    onSettled: (_data, error, bookingId) => (error ? invalidateBooking(queryClient, bookingId) : undefined),
  });
}

export interface DeclineJobInput {
  bookingId: string;
  reason?: string;
}

export function useDeclineJob() {
  const queryClient = useQueryClient();
  return useMutation<BookingItem, Error, DeclineJobInput, OptimisticContext>({
    mutationFn: ({ bookingId, reason }) => declineBooking(bookingId, reason?.trim() || undefined),
    onMutate: async ({ bookingId }) => {
      await queryClient.cancelQueries({ queryKey: jobKeys.requests() });
      return { rollback: removeRequestOptimistically(queryClient, bookingId) };
    },
    onError: (_error, _input, context) => context?.rollback(),
    onSuccess: (booking, { bookingId }) => applyBooking(queryClient, bookingId, booking),
  });
}

export function useCheckInJob(bookingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => checkInBooking(bookingId),
    onSuccess: (booking) => applyBooking(queryClient, bookingId, booking),
  });
}

export function useCancelJob(bookingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reason }: { reason?: string }) =>
      // The BFF uses the offset only when the booking has no time zone.
      cancelBooking(bookingId, reason?.trim() || undefined, -new Date().getTimezoneOffset()),
    onSuccess: (booking) => applyBooking(queryClient, bookingId, booking),
  });
}

/**
 * Receipt draft: with `times` null, the BFF's suggested window (check-in →
 * now, snapped); with times, a live preview of that window's total. Keeps the
 * previous total on screen while the next one loads.
 */
export function useReceiptDraft(bookingId: string, times: ReceiptTimes | null, enabled = true) {
  return useQuery({
    queryKey: jobKeys.receiptDraft(bookingId, times),
    queryFn: () => getServiceReceiptDraft(bookingId, times ?? undefined),
    enabled: enabled && !!bookingId,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    // A 400 means the window breaks a rule; the form explains it, so don't retry.
    retry: false,
  });
}

/** Finish the job: submits the receipt, which completes the booking and charges the customer. */
export function useSubmitReceipt(bookingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: SubmitServiceReceiptParams) => submitServiceReceipt(bookingId, params),
    onSuccess: (result) => applyBooking(queryClient, bookingId, result.booking),
  });
}
