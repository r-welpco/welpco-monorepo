import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  acceptBookingSeries,
  confirmBookingSeries,
  createBookingSeries,
  getBookingSeries,
  stopBookingSeries,
  type BookingSeries,
  type CreateBookingSeriesParams,
} from "@welpco/api-client/services/booking-series-service";
import { queryKeys } from "./keys";

/** Recurring bookings. A change to a series changes its visits, so booking caches refresh too. */

function refreshAfterSeriesChange(queryClient: QueryClient, series: BookingSeries) {
  queryClient.setQueryData(queryKeys.bookingSeries(series.id), series);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.bookingsRoot }),
    queryClient.invalidateQueries({ queryKey: ["booking"] }),
  ]);
}

export function useBookingSeries(seriesId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.bookingSeries(seriesId ?? ""),
    queryFn: () => getBookingSeries(seriesId as string),
    enabled: !!seriesId,
    staleTime: 30_000,
  });
}

/** Request a booking that repeats; resolves to its first visit. */
export function useCreateBookingSeries() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: CreateBookingSeriesParams) => createBookingSeries(params).then((created) => created.booking),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.bookingsRoot }),
  });
}

export function useAcceptBookingSeries() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ seriesId, excludedDates }: { seriesId: string; excludedDates: string[] }) =>
      acceptBookingSeries(seriesId, excludedDates),
    onSuccess: (series) => refreshAfterSeriesChange(queryClient, series),
  });
}

export function useStopBookingSeries() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ seriesId, reason }: { seriesId: string; reason?: string }) => stopBookingSeries(seriesId, reason),
    onSuccess: (series) => refreshAfterSeriesChange(queryClient, series),
  });
}

export function useConfirmBookingSeries() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (seriesId: string) => confirmBookingSeries(seriesId),
    onSuccess: (series) => refreshAfterSeriesChange(queryClient, series),
  });
}
