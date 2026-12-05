import { apiClient } from "../client";

export interface StripeConnectStatusDto {
  hasAccount: boolean;
  onboardingComplete: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  /** Where payouts are deposited; absent on an older BFF. */
  bankAccount?: { bankName: string | null; last4: string } | null;
}

export async function getStripeConnectStatus(): Promise<StripeConnectStatusDto> {
  return apiClient.get<StripeConnectStatusDto>("/api/payment/connect/status");
}

export async function syncStripeConnectAccount(): Promise<StripeConnectStatusDto> {
  return apiClient.post<StripeConnectStatusDto>("/api/payment/connect/sync");
}

export async function createStripeConnectAccountLink(
  locale: "en" | "fr",
): Promise<{ url: string }> {
  return apiClient.post<{ url: string }>("/api/payment/connect/account-link", {
    locale,
  });
}

/** How a payout line reads to the Welper it belongs to. */
export type WelperEarningStatus = "paid" | "scheduled" | "pending" | "delayed" | "on_hold";

export interface WelperEarningItem {
  bookingId: string;
  /** English offering label, e.g. "Care · Babysitter". */
  offeringLabel: string | null;
  /** Job date (`YYYY-MM-DD`). */
  scheduledDate: string | null;
  /** What the Welper receives for the job, after refunds. */
  netCents: number;
  grossCents: number;
  refundCents: number;
  status: WelperEarningStatus;
  releasedAt: string;
  /** When it was sent to the bank; null until paid. */
  paidAt: string | null;
  /** Expected payout date (`YYYY-MM-DD`) while not paid. */
  expectedPayoutDate: string | null;
}

export interface WelperEarningsSummary {
  paidCents: number;
  /** Earned and on its way. */
  upcomingCents: number;
  /** Held back, e.g. an open dispute. Not part of `upcomingCents`. */
  onHoldCents: number;
  nextPayoutDate: string | null;
  nextPayoutCents: number;
}

export interface WelperEarningsResponse {
  currency: string;
  summary: WelperEarningsSummary;
  items: WelperEarningItem[];
  total: number;
  page: number;
  limit: number;
}

/** The current Welper's payouts: totals, next payout and one line per paid job. */
export async function getWelperEarnings(
  params: { page?: number; limit?: number } = {},
): Promise<WelperEarningsResponse> {
  const page = params.page ?? 1;
  const limit = params.limit ?? 20;
  return apiClient.get<WelperEarningsResponse>(`/api/payment/earnings?page=${page}&limit=${limit}`);
}
