import { apiClient } from "@/lib/api/client";

export interface ServiceReceiptSummary {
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
  notes?: string | null;
  confirmedAt: string;
  sentToCustomerAt?: string | null;
  stripeTaxTransactionId?: string | null;
  stripeTaxTransactionStatus?: string | null;
  stripeTaxTransactionError?: string | null;
  evidenceFiles?: Array<{ id?: string; key: string; signedUrl?: string | null }>;
}

export interface AdminBookingDetail {
  reschedules?: { id: string; status: string; requestedBy: string; originalStart: string; proposedStart: string; expiresAt: string }[];
  promo?: { code: string; percentage: number } | null;
  id: string;
  customerId: string;
  welperId: string;
  serviceOfferingId: string;
  status: string;
  answers: Record<string, string | number | boolean>;
  scheduledDate: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  durationMinutes: number | null;
  timezoneName?: string | null;
  hourlyRate: number | null;
  totalPrice: number | null;
  address: Record<string, string> | null;
  notes: string | null;
  cancellationReason: string | null;
  cancelledBy?: string | null;
  requestExpiresAt?: string | null;
  cancellationSource?: string | null;
  cancellationFeeCents?: number;
  declineReason: string | null;
  acceptedAt: string | null;
  declinedAt: string | null;
  cancelledAt: string | null;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  refundSummary?: { capturedCents: number; refundedCents: number; netPaidCents: number; currency: string };

  paymentPhase?: string | null;
  captureEligibleAt?: string | null;
  paymentAuthorizationStatus?: string | null;
  paymentAuthorizationDueAt?: string | null;
  paymentAuthorizationDeadlineAt?: string | null;
  paymentAuthorizationExpiresAt?: string | null;
  paymentAuthorizationRiskCode?: string | null;
  paymentAuthorizationLastAttemptAt?: string | null;
  paymentAuthorizationAttemptCount?: number;
  paymentAuthorizationFailureCode?: string | null;
  paymentAuthorizationFailureMessage?: string | null;
  stripePaymentIntentId?: string | null;
  stripeDashboardUrl?: string | null;
  stripeChargeId?: string | null;
  paymentCardBrand?: string | null;
  paymentCaptureReason?: string | null;
  disputeReportDeadlineAt?: string | null;
  serviceReceipt?: ServiceReceiptSummary | null;
  customerFirstName?: string | null;
  welperDisplayName?: string | null;
  offeringLabel?: string | null;
  customerPhotoUrl?: string | null;
}

export interface BookingLinks {
  jobs: { id: string; title: string; status: string }[];
  disputes: {
    id: string; subject: string; status: string; createdAt: string; respondedAt: string | null;
    evidenceCount: number; responseEvidenceCount: number;
  }[];
}

export function getBookingLinks(id: string) {
  return apiClient.get<BookingLinks>("/api/admin/bookings/" + encodeURIComponent(id) + "/links");
}

export async function getAdminBooking(bookingId: string): Promise<AdminBookingDetail> {
  return apiClient.get<AdminBookingDetail>(
    `/api/admin/bookings/${encodeURIComponent(bookingId)}`,
  );
}

export interface AdminBookingsListResponse {
  data: AdminBookingDetail[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export async function searchAdminBookings(params: {
  page?: number;
  limit?: number;
  customerId?: string;
  welperId?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  paymentIssue?: boolean;
  reference?: string;
  sortBy?: "createdAt" | "updatedAt" | "scheduledDate";
  sortDir?: "asc" | "desc";
}, signal?: AbortSignal): Promise<AdminBookingsListResponse> {
  return apiClient.get<AdminBookingsListResponse>("/api/admin/bookings", {
    signal,
    params: {
      page: params.page,
      limit: params.limit,
      customerId: params.customerId?.trim() || undefined,
      welperId: params.welperId?.trim() || undefined,
      status: params.status?.trim() || undefined,
      dateFrom: params.dateFrom?.trim() || undefined,
      dateTo: params.dateTo?.trim() || undefined,
      paymentIssue: params.paymentIssue || undefined,
      reference: params.reference,
      sortBy: params.sortBy,
      sortDir: params.sortDir,
      includeDisplay: true,
    },
  });
}

export async function adminCancelBooking(
  bookingId: string,
  reason: string,
): Promise<AdminBookingDetail> {
  return apiClient.post<AdminBookingDetail>(
    `/api/admin/bookings/${encodeURIComponent(bookingId)}/cancel`,
    { reason },
  );
}

export async function refreshAdminBookingPayment(
  bookingId: string,
): Promise<AdminBookingDetail> {
  return apiClient.post<AdminBookingDetail>(
    `/api/admin/bookings/${encodeURIComponent(bookingId)}/payment/refresh`,
  );
}
