import { apiClient, ApiClientError } from "../client";

/**
 * SHARE-004 — Share hub data access.
 *
 * The sharing endpoints live under `profiles/me` on the BFF (welper-only):
 * - `GET  /api/profiles/me`                → hydrated welper profile (has `handle`)
 * - `POST /api/profiles/me/handle`         → set-once vanity handle claim
 * - `GET  /api/profiles/me/profile-views`  → view totals by src (SHARE-005)
 *
 * Note: for welpers `user.id` (JWT userId) *is* the public `welperId` used by
 * `/welper/{id}` and `/api/search/welpers/:id` — no extra lookup needed.
 */

export interface ShareProfileInfo {
  welperId: string;
  /** Vanity handle; null until claimed (set-once). */
  handle: string | null;
  blockedReason: "private" | "incomplete" | null;
}

const sources = ["link", "qr", "story", "square", "og", "qr-story", "qr-square", "qr-landscape", "direct", "unknown"] as const;
type Source = typeof sources[number];
interface SourceViews { src: Source; count: number }

export interface ProfileViewStats {
  total: number;
  last30DaysTotal: number;
  totalsBySrc: SourceViews[];
  // Older servers expose only the recent total. Never substitute all-time sources for it.
  last30DaysBySrc?: SourceViews[];
}

/** Handle claim failures the form turns into specific inline errors. */
export type ClaimHandleErrorCode =
  | "INVALID_HANDLE"
  | "HANDLE_RESERVED"
  | "HANDLE_ALREADY_SET"
  | "HANDLE_TAKEN"
  | "UNKNOWN";

export class ClaimHandleError extends Error {
  constructor(
    public claimCode: ClaimHandleErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ClaimHandleError";
  }
}

export function handleClaimIssue(error: unknown) {
  switch (error instanceof ClaimHandleError && error.claimCode) {
    case "HANDLE_TAKEN": return "taken";
    case "HANDLE_RESERVED": return "reserved";
    case "HANDLE_ALREADY_SET": return "alreadySet";
    case "INVALID_HANDLE": return "format";
    default: return "generic";
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/** Minimal share info from the hydrated `/api/profiles/me` welper payload. */
export async function getShareProfileInfo(): Promise<ShareProfileInfo | null> {
  const response = await apiClient.get<unknown>("/api/profiles/me");
  if (!isRecord(response)) return null;
  const welperId =
    typeof response.welperId === "string"
      ? response.welperId
      : typeof response.userId === "string"
        ? response.userId
        : null;
  if (!welperId) return null;
  return {
    welperId,
    blockedReason: response.profileCompletionStatus === "Incomplete" ? "incomplete"
      : response.profileVisibility === "Private" ? "private" : null,
    handle: typeof response.handle === "string" && response.handle ? response.handle : null,
  };
}

const CLAIM_CODES: readonly ClaimHandleErrorCode[] = [
  "INVALID_HANDLE",
  "HANDLE_RESERVED",
  "HANDLE_ALREADY_SET",
  "HANDLE_TAKEN",
];

/** `POST /api/profiles/me/handle` — set-once; throws `ClaimHandleError` with the BFF code. */
export async function claimHandle(handle: string): Promise<{ handle: string }> {
  try {
    const response = await apiClient.post<unknown>("/api/profiles/me/handle", { handle });
    if (isRecord(response) && typeof response.handle === "string") {
      return { handle: response.handle };
    }
    // 201 without a JSON body — the claim succeeded; echo the input.
    return { handle };
  } catch (error) {
    if (error instanceof ApiClientError) {
      const bodyCode =
        isRecord(error.body) && typeof error.body.code === "string"
          ? error.body.code
          : error.code;
      const code = CLAIM_CODES.find((c) => c === bodyCode) ?? "UNKNOWN";
      throw new ClaimHandleError(code, error.message);
    }
    throw error;
  }
}

function sourceRows(value: unknown): SourceViews[] {
  if (!Array.isArray(value)) throw new Error("Missing profile view sources");
  return value.map((row) => {
    if (!isRecord(row) || typeof row.src !== "string" || !isCount(row.count)) {
      throw new Error("Invalid profile view source");
    }
    const src = sources.find((key) => key === row.src) ?? "unknown";
    return { src, count: row.count };
  });
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export async function getProfileViewStats(): Promise<ProfileViewStats> {
  const response = await apiClient.get<unknown>("/api/profiles/me/profile-views");
  if (!isRecord(response) || !isCount(response.total) || !isCount(response.last30DaysTotal)) {
    throw new Error("Invalid profile view totals");
  }
  return {
    total: response.total,
    last30DaysTotal: response.last30DaysTotal,
    totalsBySrc: sourceRows(response.totalsBySrc),
    last30DaysBySrc: response.last30DaysBySrc === undefined ? undefined : sourceRows(response.last30DaysBySrc),
  };
}
