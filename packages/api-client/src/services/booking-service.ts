import { apiClient } from "../client";
import { normalizeServiceQuestions } from "./service-questions-utils";

// ─── Types ──────────────────────────────────────────────────────────────

export type BookingStatus =
  | "pending"
  | "accepted"
  | "in_progress"
  | "completed"
  | "payment_released"
  | "declined"
  | "cancelled"
  | "disputed"
  | "no_show";

/**
 * Wave 2 (BFF): a single S3-backed evidence file attached to a service receipt.
 * `signedUrl` is presigned at response time (default 15 min TTL) and is `null`
 * when the BFF presigner is misconfigured or signing failed transiently.
 */
export interface ReceiptEvidenceFile {
  id?: string;
  /** Raw S3 key — do not surface to end users; render `signedUrl` instead. */
  key: string;
  signedUrl: string | null;
}

export interface ServiceReceipt {
  originalSubtotalCents?: number;
  discountCents?: number;
  id: string;
  bookingId: string;
  billingCheckInAt: string;
  billingCheckOutAt: string;
  hourlyRate: number;
  subtotalCents: number;
  taxCents: number;
  taxRateBps: number;
  totalCents: number;
  currency: string;
  notes: string | null;
  confirmedAt: string;
  sentToCustomerAt: string | null;
  /**
   * Wave 2 (BFF): always an array (empty when the welper hasn't attached any
   * files). Each item carries a short-lived presigned `signedUrl` for download.
   */
  evidenceFiles: ReceiptEvidenceFile[];
}

export interface ServiceReceiptDraft {
  originalSubtotalCents?: number;
  discountCents?: number;
  subtotalCents?: number;
  bookingId: string;
  hourlyRate: number;
  suggestedBillingCheckInAt: string;
  suggestedBillingCheckOutAt: string;
  computedTotalCents: number;
  currency: string;
  authorizedHoldCents: number | null;
  confirmedReceipt: ServiceReceipt | null;
}

export interface ConfirmServiceReceiptResponse {
  booking: BookingItem;
  receipt: ServiceReceipt;
  deltaPayment?: {
    clientSecret: string | null;
    paymentIntentId: string;
    requiresAction: boolean;
  };
}

export interface MoveDetails {
  latest?: string | null;
  reusesHold?: boolean;
  earliest: string;
  visitWindow?: { from: string; through: string };
  originalStart: string;
  pending: { id: string; proposedStart: string; expiresAt: string; mine: boolean } | null;
}

export type MoveAction = "accept" | "decline" | "withdraw" | "request";

export interface BookingItem {
  reschedule?: MoveDetails | null;
  rescheduleUnavailable?: "tooLate" | "cutoff" | "marketplace" | "payment" | "series" | "schedule" | null;
  promo?: import("./promo-service").BookingPromo | null;
  id: string;
  customerId: string;
  welperId: string;
  serviceOfferingId: string;
  status: BookingStatus;
  answers: Record<string, string | number | boolean>;

  scheduledDate: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  durationMinutes: number | null;
  timezoneName?: string | null;

  hourlyRate: number | null;
  totalPrice: number | null;
  /** Customer list summary. Detail responses include the full service receipt. */
  receiptTotalCents?: number;
  welperEarningsCents?: number | null;
  /** Booked hours at the booked rate, as the Welper's share; an estimate until the receipt is in. */
  welperEstimatedEarningsCents?: number | null;

  address: Record<string, string> | null;
  notes: string | null;

  cancellationReason: string | null;
  requestExpiresAt?: string | null;
  cancellationSource?: "customer" | "welper" | "admin" | "payment_authorization_deadline" | "request_expired" | null;
  cancellationFeeCents?: number;
  declineReason: string | null;

  acceptedAt: string | null;
  /** First time the Welper opened the request. */
  welperSeenAt?: string | null;
  /** Set when this booking is one visit of a recurring series. */
  seriesId?: string | null;
  declinedAt: string | null;
  cancelledAt: string | null;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  completedAt: string | null;

  createdAt: string;
  updatedAt: string;

  availableActions?: string[];
  checkInAvailableAt?: string | null;

  refundSummary?: { capturedCents: number; refundedCents: number; netPaidCents: number; currency: string };

  paymentPhase?:
    | "none"
    | "scheduled"
    | "pending"
    | "requires_action"
    | "authorized"
    | "captured"
    | "canceled"
    | "failed";
  captureEligibleAt?: string | null;
  paymentAuthorizationStatus?: string | null;
  paymentAuthorizationDueAt?: string | null;
  paymentAuthorizationDeadlineAt?: string | null;
  paymentAuthorizationExpiresAt?: string | null;
  paymentAuthorizationRiskCode?: string | null;
  paymentAuthorizationFailureCode?: string | null;
  paymentAuthorizationFailureMessage?: string | null;
  paymentClientSecret?: string | null;
  serviceReceipt?: ServiceReceipt | null;
  customerFirstName?: string | null;
  customerPhotoUrl?: string | null;
  /** Welper public name ("Jane D."); set on list and detail. Null without a profile. */
  welperDisplayName?: string | null;
  /** Welper profile photo URL; set on list and detail. */
  welperPhotoUrl?: string | null;
  /** English offering label ("Care · Babysitter" or "Care"); set on list and detail. */
  offeringLabel?: string | null;
  /** Last moment to file a problem report after completion; null while in progress. */
  disputeReportDeadlineAt?: string | null;
}

export interface BookingListResponse {
  data: BookingItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /** Present when the request named a `group`. */
  groupCounts?: Record<BookingGroup, number>;
}

export type BookingGroup = "upcoming" | "past" | "cancelled";

export interface BookingListParams {
  order?: "visit";
  /** Group of statuses; the response then carries `groupCounts`. */
  group?: BookingGroup;
  status?: BookingStatus;
  role?: "customer" | "welper";
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface CreateBookingParams {
  promoCode?: string;
  promoRevision?: string;
  welperId: string;
  offeringId: string;
  serviceQuestionCategoryId?: string;
  answers: Record<string, string | number | boolean>;
  scheduledDate?: string;
  scheduledStartTime?: string;
  scheduledEndTime?: string;
  durationMinutes?: number;
  address?: Record<string, string>;
  notes?: string;
  /** Timezone offset in minutes (e.g. -300 for EST) for cancellation policy */
  timezoneOffsetMinutes?: number;
  /** IANA timezone for the service location, for example America/Toronto. */
  timezoneName?: string;
  jobPostingId?: string;
  jobApplicationId?: string;
}

// ─── Service Question Types ──────────────────────────────────────────────

export type ServiceQuestionType =
  | "TEXT"
  | "NUMBER"
  | "DATE"
  | "TIME"
  | "CHOICE"
  | "BOOLEAN"
  | "ENTITY_REFERENCE";

export interface ServiceQuestionOption {
  value: string;
  label: string;
}

export interface ServiceQuestionValidation {
  required?: boolean;
  min?: number;
  max?: number;
  pattern?: string;
}

export interface ServiceQuestion {
  id: string;
  serviceCategoryId: string;
  questionId: string;
  displayOrder: number;
  isRequired: boolean;
  conditionalLogic?: {
    showIf?: { questionId: string; value: string | number | boolean };
  };
  question: {
    id: string;
    type: ServiceQuestionType;
    label: string;
    placeholder?: string;
    helpText?: string;
    validationRules?: ServiceQuestionValidation;
    options?: ServiceQuestionOption[];
    entityType?: "CHILD" | "PERSON" | "PET";
    displayOrder: number;
  };
}

// ─── API Functions ──────────────────────────────────────────────────────

/** Create a booking request. */
export async function createBooking(params: CreateBookingParams): Promise<BookingItem> {
  return apiClient.post<BookingItem>("/api/bookings", params);
}

/** List bookings for the current user with optional filters. */
export async function getBookings(params: BookingListParams = {}): Promise<BookingListResponse> {
  return apiClient.get<BookingListResponse>("/api/bookings", { params: params as Record<string, string | number | boolean | undefined> });
}

/** Get a single booking by ID. */
export async function getBookingById(bookingId: string): Promise<BookingItem> {
  return apiClient.get<BookingItem>(`/api/bookings/${bookingId}`);
}

/** Welper accepts a booking. */
export async function acceptBooking(bookingId: string): Promise<BookingItem> {
  return apiClient.patch<BookingItem>(`/api/bookings/${bookingId}/accept`);
}

/** Welper declines a booking. */
export async function declineBooking(bookingId: string, reason?: string): Promise<BookingItem> {
  return apiClient.patch<BookingItem>(`/api/bookings/${bookingId}/decline`, { reason });
}

/** Cancel a booking (customer or welper). */
export async function cancelBooking(
  bookingId: string,
  reason?: string,
  timezoneOffsetMinutes?: number,
): Promise<BookingItem> {
  return apiClient.patch<BookingItem>(`/api/bookings/${bookingId}/cancel`, {
    reason,
    timezoneOffsetMinutes,
  });
}

/** Welper checks in (starts service). */
export async function checkInBooking(bookingId: string): Promise<BookingItem> {
  return apiClient.patch<BookingItem>(`/api/bookings/${bookingId}/check-in`);
}

/** Welper checks out (completes service). */
export async function checkOutBooking(bookingId: string): Promise<BookingItem> {
  return apiClient.patch<BookingItem>(`/api/bookings/${bookingId}/check-out`);
}

/** Draft or confirmed service receipt (welper in progress, or either party after confirm). */
export async function getServiceReceiptDraft(bookingId: string, params?: { billingCheckInAt: string; billingCheckOutAt: string }): Promise<ServiceReceiptDraft> {
  return apiClient.get<ServiceReceiptDraft>(`/api/bookings/${bookingId}/service-receipt`, { params });
}

export interface SubmitServiceReceiptParams {
  billingCheckInAt: string;
  billingCheckOutAt: string;
  notes?: string;
  /** Photo keys from `uploadReceiptEvidence` (max 5). */
  evidenceKeys?: string[];
}

/** Welper confirms receipt and triggers customer charge. */
export async function submitServiceReceipt(
  bookingId: string,
  params: SubmitServiceReceiptParams,
): Promise<ConfirmServiceReceiptResponse> {
  return apiClient.post<ConfirmServiceReceiptResponse>(`/api/bookings/${bookingId}/service-receipt`, params);
}

/** Fetch service questions for a given service category (public endpoint). */
export async function getServiceQuestions(
  serviceCategoryId: string,
): Promise<ServiceQuestion[]> {
  const raw = await apiClient.get<ServiceQuestion[]>(
    `/api/service-questions/service/${encodeURIComponent(serviceCategoryId)}`,
    { skipAuth: true },
  );
  return normalizeServiceQuestions(raw);
}

export interface BookingOpenings {
  flexible: boolean;
  zone: string;
  days: { date: string; windows: { startTime: string; endTime: string }[] }[];
}

export function moveOpeningsQuery(id: string, from: string, enabled: boolean) {
  return {
    queryKey: ["booking-openings", "move", id, from] as const,
    enabled,
    queryFn: () => apiClient.get<BookingOpenings>(`/api/bookings/${id}/reschedule/openings`, { params: { from } }),
    staleTime: 0,
    retry: 1,
  };
}

export async function changeAppointment(id: string, proposal: MoveDetails["pending"], action: MoveAction, date: string, time: string) {
  const path = `/api/bookings/${id}/reschedule`;
  if (action === "request") return apiClient.post<{ id: string }>(path, { date, time });
  if (!proposal) throw new Error("Missing proposal");
  return apiClient.patch<{ status: string }>(path + "/" + proposal.id, { action });
}

export function bookingOpeningsQuery(welperId: string | null | undefined, from: string) {
  return {
    queryKey: ["booking-openings", welperId, from] as const,
    enabled: !!welperId,
    queryFn: () => apiClient.get<BookingOpenings>(`/api/bookings/availability/${welperId}`, { params: { from } }),
    staleTime: 0,
    retry: 1,
    refetchInterval: 60_000,
  };
}

/** Omit the end date when checking a change to the whole recurring week. */
export async function getUpcomingBookings(dateFrom: string, dateTo?: string) {
  const params = { dateFrom, dateTo, group: "upcoming" as const, limit: 100 };
  const first = await getBookings(params);
  const data = [...first.data];
  for (let page = 2; page <= first.totalPages; page++) {
    data.push(...(await getBookings({ ...params, page })).data);
  }
  return { ...first, data };
}

/** Keep the calendar separate from the paginated jobs list, under the same invalidation key. */
export function welperWeekQuery(dateFrom: string, dateTo: string) {
  return {
    queryKey: ["bookings", "welper-week", dateFrom, dateTo] as const,
    queryFn: () => getUpcomingBookings(dateFrom, dateTo),
    staleTime: 0,
    refetchInterval: 60_000,
  };
}
