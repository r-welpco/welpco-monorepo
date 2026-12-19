import { apiClient } from "../client";
import type { BookingItem, CreateBookingParams } from "./booking-service";

// ─── Types ──────────────────────────────────────────────────────────────

export type BookingSeriesStatus = "pending" | "active" | "ended" | "declined";

export type BookingSeriesVisitState =
  | "requested"
  | "planned"
  | "conflict"
  | "excluded"
  | "skipped"
  | "booked"
  | "cancelled"
  | "done";

export interface BookingSeriesVisit {
  /** `yyyy-MM-dd` */
  date: string;
  state: BookingSeriesVisitState;
  originalDate?: string;
  startTime?: string;
  endTime?: string;
  bookingId?: string;
}

/** A booking that repeats. Each visit is an ordinary booking with this series id. */
export interface BookingSeries {
  id: string;
  status: BookingSeriesStatus;
  customerId: string;
  welperId: string;
  firstBookingId: string | null;
  /** 1 = every week, 2 = every two weeks. */
  intervalWeeks: number;
  startDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  endDate: string | null;
  maxVisits: number | null;
  /** customer, welper or system. */
  endedBy: string | null;
  endReason: string | null;
  /** The customer confirms the series again by this date. */
  confirmBy: string;
  needsConfirmation: boolean;
  visits: BookingSeriesVisit[];
  canAccept: boolean;
  canStop: boolean;
  canConfirm: boolean;
  /** After a stop: visits too close to cancel free of charge, left in place. */
  keptBookingIds?: string[];
}

export interface CreateBookingSeriesParams extends CreateBookingParams {
  intervalWeeks: 1 | 2;
  /** Last day a visit may fall on. */
  endDate?: string;
  /** Number of visits, the first included. */
  maxVisits?: number;
}

// ─── API Functions ──────────────────────────────────────────────────────

/** Request a booking that repeats. The booking fields describe the first visit. */
export async function createBookingSeries(
  params: CreateBookingSeriesParams,
): Promise<{ series: BookingSeries; booking: BookingItem }> {
  return apiClient.post("/api/booking-series", params);
}

export async function getBookingSeries(seriesId: string): Promise<BookingSeries> {
  return apiClient.get<BookingSeries>(`/api/booking-series/${encodeURIComponent(seriesId)}`);
}

/** Welper accepts the whole series, leaving out the dates they cannot do. */
export async function acceptBookingSeries(seriesId: string, excludedDates: string[] = []): Promise<BookingSeries> {
  return apiClient.post<BookingSeries>(`/api/booking-series/${encodeURIComponent(seriesId)}/accept`, {
    excludedDates,
  });
}

export async function stopBookingSeries(seriesId: string, reason?: string): Promise<BookingSeries> {
  return apiClient.post<BookingSeries>(`/api/booking-series/${encodeURIComponent(seriesId)}/stop`, {
    ...(reason ? { reason } : {}),
  });
}

/** Customer keeps the series going for another three months. */
export async function confirmBookingSeries(seriesId: string): Promise<BookingSeries> {
  return apiClient.post<BookingSeries>(`/api/booking-series/${encodeURIComponent(seriesId)}/confirm`, {});
}
