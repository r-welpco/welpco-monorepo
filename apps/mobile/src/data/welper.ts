/**
 * Welper home & setup data (docs/mobile-phase-3-plan.md, W-D1/W-D4/W-D5):
 * setup checklist, own profile, weekly hours, days off, holidays, payout
 * account, Today's jobs and the customer-mode bootstrap.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@welpco/api-client";
import { getBookings, type BookingItem } from "@welpco/api-client/services/booking-service";
import {
  addAvailabilityException,
  getAvailability,
  getAvailabilityExceptions,
  getHolidays,
  getWelperProfile,
  removeAvailabilityException,
  updateAvailability,
} from "@welpco/api-client/services/profile-service";
import {
  createStripeConnectAccountLink,
  getStripeConnectStatus,
  getWelperEarnings,
  syncStripeConnectAccount,
} from "@welpco/api-client/services/stripe-connect-service";
import { getWelperSetupChecklist } from "@welpco/api-client/services/welper-setup-service";
import { todayLocalIso } from "@welpco/domain";
import { useAuth } from "@/auth/auth-context";
import type { ApiTimeSlot } from "@/features/availability/draft";
import { utcDate } from "@/features/availability/days-off";
import { openInAppBrowser } from "@/features/welper-home/in-app-browser";
import { queryKeys } from "./keys";

/** Keys local to the welper side; bookings stay under `bookingsRoot` so job mutations refresh Today. */
export const welperKeys = {
  checklist: ["welperSetupChecklist"] as const,
  profile: ["welperProfile"] as const,
  availability: ["welperAvailability"] as const,
  exceptionsRoot: ["welperAvailabilityExceptions"] as const,
  exceptions: (calendarId: string) => ["welperAvailabilityExceptions", calendarId] as const,
  holidays: (country: string, province: string | null, year: number) =>
    ["holidays", country, province ?? "", year] as const,
  payoutStatus: ["stripeConnectStatus"] as const,
  earnings: ["welperEarnings"] as const,
  today: queryKeys.bookings({ view: "welperToday" }),
  stats: queryKeys.bookings({ view: "welperStats" }),
};

/** A Welper account acting as a Welper (not in customer mode). */
export function useIsWelperMode(): boolean {
  const { account, mode } = useAuth();
  return account?.accountType === "Welper" && mode === "welper";
}

type QueryClient = ReturnType<typeof useQueryClient>;

function invalidateChecklist(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: welperKeys.checklist });
}

/** Go-live checklist (`GET /profiles/me/setup-checklist`). */
export function useWelperChecklist() {
  const enabled = useIsWelperMode();
  return useQuery({ queryKey: welperKeys.checklist, queryFn: getWelperSetupChecklist, enabled });
}

/** The Welper's own profile (`GET /profiles/me` as a Welper): name, photo, rating, service area. */
export function useWelperProfile() {
  const enabled = useIsWelperMode();
  return useQuery({ queryKey: welperKeys.profile, queryFn: () => getWelperProfile(), enabled });
}

/** Weekly schedule; null when none exists yet. */
export function useAvailability() {
  const enabled = useIsWelperMode();
  return useQuery({ queryKey: welperKeys.availability, queryFn: () => getAvailability(""), enabled });
}

/** Replaces the whole weekly schedule (PUT is not validated server-side; validate first). */
export function useSaveAvailability() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (timeSlots: ApiTimeSlot[]) =>
      updateAvailability("", { timeSlots, recurringPattern: "weekly" }),
    onSuccess: (schedule) => {
      if (schedule) queryClient.setQueryData(welperKeys.availability, schedule);
      void queryClient.invalidateQueries({ queryKey: welperKeys.availability });
      void queryClient.invalidateQueries({ queryKey: welperKeys.exceptionsRoot });
      void invalidateChecklist(queryClient);
    },
  });
}

/** Full and partial days off, including flexible schedules. */
export function useAvailabilityExceptions(calendarId: string | null | undefined) {
  const enabled = useIsWelperMode() && !!calendarId;
  return useQuery({
    queryKey: welperKeys.exceptions(calendarId ?? ""),
    queryFn: () => getAvailabilityExceptions(calendarId ?? ""),
    enabled,
  });
}

export interface NewDayOff {
  startTime?: string;
  endTime?: string;
  calendarId: string;
  /** "YYYY-MM-DD" */
  date: string;
  endDate?: string | null;
  reason?: string | null;
}

/** Blocks a date or range (`available: false`). */
export function useAddException() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ calendarId, date, endDate, startTime, endTime, reason }: NewDayOff) =>
      addAvailabilityException(calendarId, {
        date: utcDate(date), startTime, endTime,
        ...(endDate && endDate !== date ? { endDate: utcDate(endDate) } : {}),
        available: false,
        ...(reason?.trim() ? { reason: reason.trim() } : {}),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: welperKeys.exceptionsRoot }),
  });
}

export function useRemoveException() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (exceptionId: string) => removeAvailabilityException(exceptionId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: welperKeys.exceptionsRoot }),
  });
}

/** Public holidays for a province (or national ones without a province) in `year`. */
export function useHolidays(province: string | null | undefined, year: number, options: { country?: string; enabled?: boolean } = {}) {
  const country = options.country || "CA";
  const provinceCode = province?.trim() || null;
  return useQuery({
    queryKey: welperKeys.holidays(country, provinceCode, year),
    queryFn: () => getHolidays({ countryCode: country, provinceCode, from: `${year}-01-01`, to: `${year}-12-31` }),
    enabled: options.enabled ?? true,
    staleTime: 24 * 60 * 60_000,
  });
}

/** Stripe Connect status (`GET /payment/connect/status`). */
export function usePayoutStatus() {
  const enabled = useIsWelperMode();
  return useQuery({ queryKey: welperKeys.payoutStatus, queryFn: getStripeConnectStatus, enabled });
}

export const EARNINGS_PAGE_SIZE = 20;

/** Payout totals and history (`GET /payment/earnings`), 20 lines per page. */
export function useWelperEarnings() {
  const enabled = useIsWelperMode();
  return useInfiniteQuery({
    queryKey: welperKeys.earnings,
    queryFn: ({ pageParam }) => getWelperEarnings({ page: pageParam, limit: EARNINGS_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.limit < last.total ? last.page + 1 : undefined),
    enabled,
  });
}

/**
 * Opens Stripe onboarding (or account management) in the in-app browser,
 * then syncs the account once the person is back (W-D5). Resolves with the
 * fresh status; the checklist refreshes too.
 */
export function useStartPayoutOnboarding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ locale, tint }: { locale: "en" | "fr"; tint?: string }) => {
      const { url } = await createStripeConnectAccountLink(locale);
      await openInAppBrowser(url, { tint });
      // Sync pulls the latest from Stripe; fall back to the stored status if it fails.
      return syncStripeConnectAccount().catch(() => getStripeConnectStatus());
    },
    onSuccess: (status) => {
      queryClient.setQueryData(welperKeys.payoutStatus, status);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: welperKeys.payoutStatus });
      void invalidateChecklist(queryClient);
    },
  });
}

export interface WelperTodayJobs {
  inProgress: BookingItem[];
  accepted: BookingItem[];
  /** Requests waiting for an answer. */
  pendingCount: number;
}

/** Jobs for Today: in progress, accepted from today on, and the pending-request count. */
export function useWelperTodayJobs() {
  const enabled = useIsWelperMode();
  return useQuery({
    queryKey: welperKeys.today,
    queryFn: async (): Promise<WelperTodayJobs> => {
      const [inProgress, accepted, pending] = await Promise.all([
        getBookings({ status: "in_progress", limit: 10 }),
        getBookings({ order: "visit", status: "accepted", dateFrom: todayLocalIso(), limit: 50 }),
        getBookings({ status: "pending", limit: 1 }),
      ]);
      return { inProgress: inProgress.data, accepted: accepted.data, pendingCount: pending.total };
    },
    enabled,
  });
}

/** Completed jobs (completed + paid out) for the stats row. */
export function useWelperJobsDone() {
  const enabled = useIsWelperMode();
  return useQuery({
    queryKey: welperKeys.stats,
    queryFn: async () => {
      const [completed, released] = await Promise.all([
        getBookings({ status: "completed", limit: 1 }),
        getBookings({ status: "payment_released", limit: 1 }),
      ]);
      return completed.total + released.total;
    },
    enabled,
    staleTime: 5 * 60_000,
  });
}

/**
 * Creates the customer profile if missing (idempotent). Sent as a customer
 * explicitly, since the stored mode still says Welper at this point (W-D2).
 */
export function useEnsureCustomerProfile() {
  return useMutation({
    mutationFn: () =>
      apiClient.post<unknown>("/api/profiles/me/customer-profile", undefined, {
        headers: { "X-Welpco-Role": "customer" },
      }),
  });
}
