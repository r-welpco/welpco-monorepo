"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import {
  acceptBookingSeries,
  confirmBookingSeries,
  createBookingSeries,
  getBookingSeries,
  stopBookingSeries,
  type BookingSeries,
  type CreateBookingSeriesParams,
} from "@/lib/services/booking-series-service";

export function useBookingSeries(seriesId: string | null | undefined) {
  const { status } = useSession();
  return useQuery({
    queryKey: ["booking-series", seriesId],
    queryFn: () => getBookingSeries(seriesId as string),
    enabled: !!seriesId && status === "authenticated",
    staleTime: 30 * 1000,
  });
}

/** Every change to a series also changes its visits, so the booking caches are refreshed too. */
function useSeriesMutation<TVariables>(mutationFn: (variables: TVariables) => Promise<BookingSeries>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (series) => {
      queryClient.setQueryData(["booking-series", series.id], series);
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      queryClient.invalidateQueries({ queryKey: ["booking"] });
    },
  });
}

export function useCreateBookingSeries() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: CreateBookingSeriesParams) => createBookingSeries(params),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
    },
  });
}

export function useAcceptBookingSeries() {
  return useSeriesMutation(({ seriesId, excludedDates }: { seriesId: string; excludedDates: string[] }) =>
    acceptBookingSeries(seriesId, excludedDates),
  );
}

export function useStopBookingSeries() {
  return useSeriesMutation(({ seriesId, reason }: { seriesId: string; reason?: string }) =>
    stopBookingSeries(seriesId, reason),
  );
}

export function useConfirmBookingSeries() {
  return useSeriesMutation((seriesId: string) => confirmBookingSeries(seriesId));
}
