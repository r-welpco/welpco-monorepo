import { apiClient, ApiClientError } from "../client";

/** Someone the current user has blocked. */
export interface BlockedUser {
  userId: string;
  /** Short name, e.g. "Marie T."; empty when the account has no profile. */
  name: string;
  blockedAt: string;
}

export const USER_REPORT_REASONS = ["harassment", "inappropriate", "fraud", "safety", "other"] as const;
export type UserReportReason = (typeof USER_REPORT_REASONS)[number];

export interface ReportUserInput {
  reason: UserReportReason;
  details?: string;
  /** The booking the report is about; it must be between the two people. */
  bookingId?: string;
  alsoBlock?: boolean;
}

export async function listBlockedUsers(): Promise<BlockedUser[]> {
  return apiClient.get<BlockedUser[]>("/api/users/me/blocks");
}

/**
 * Closes contact both ways: no new booking, job application or chat message.
 * Bookings the two already share are not cancelled. Safe to call twice.
 */
export async function blockUser(userId: string): Promise<void> {
  await apiClient.post(`/api/users/${userId}/block`, {});
}

export async function unblockUser(userId: string): Promise<void> {
  await apiClient.delete(`/api/users/${userId}/block`);
}

/** Sends a report to the Welpco team; `alsoBlock` blocks the person in the same call. */
export async function reportUser(
  userId: string,
  input: ReportUserInput,
): Promise<{ ticketId: string; blocked: boolean }> {
  const details = input.details?.trim();
  return apiClient.post<{ ticketId: string; blocked: boolean }>(`/api/users/${userId}/report`, {
    reason: input.reason,
    ...(details ? { details } : {}),
    ...(input.bookingId ? { bookingId: input.bookingId } : {}),
    ...(input.alsoBlock ? { alsoBlock: true } : {}),
  });
}

/** True when the backend refused an action because one of the two people blocked the other. */
export function isUserBlockedError(error: unknown): boolean {
  return error instanceof ApiClientError && error.code === "USER_BLOCKED";
}
