import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createBooking, getServiceQuestions, type CreateBookingParams } from "@welpco/api-client/services/booking-service";
import { validatePromo } from "@welpco/api-client/services/promo-service";
import { getPublicWelperProfile } from "@welpco/api-client/services/service-discovery.service";
import { useAuth } from "@/auth/auth-context";
import { queryKeys } from "./keys";

/**
 * Data for the booking flow (docs/mobile-phase-2-plan.md, D4/D7). Keys are
 * shared with the welper profile and bookings screens, so the profile the
 * customer just viewed is already cached when the flow opens.
 */

/** Public welper profile: name, photo, offerings, weekly hours. */
export function useBookingWelper(welperId: string | null) {
  return useQuery({
    queryKey: queryKeys.welper(welperId ?? ""),
    queryFn: () => getPublicWelperProfile(welperId!),
    enabled: !!welperId,
  });
}

/** Questions for a service type (public endpoint). */
export function useServiceQuestions(categoryId: string | null) {
  return useQuery({
    queryKey: queryKeys.serviceQuestions(categoryId ?? ""),
    queryFn: () => getServiceQuestions(categoryId!),
    enabled: !!categoryId,
    staleTime: 10 * 60 * 1000,
  });
}

/**
 * Promo preview for a code (`POST /api/promotions/validate`). Same key shape
 * as web; never cached across attempts, never retried (errors are answers).
 */
export function usePromoPreview(code: string | null, offeringId: string | null, durationMinutes?: number) {
  const { account } = useAuth();
  return useQuery({
    queryKey: ["promo-preview", account?.id, code, offeringId, durationMinutes] as const,
    queryFn: () => validatePromo(code!, offeringId!, durationMinutes),
    enabled: !!code && !!offeringId,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** Request a booking. Refreshes every bookings list on success. */
export function useCreateBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: CreateBookingParams) => createBooking(params),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.bookingsRoot }),
  });
}
