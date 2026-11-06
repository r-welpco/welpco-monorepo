import { apiClient } from "../client";

/**
 * Token-based session endpoints (`/api/auth/login`, `/api/auth/refresh`).
 *
 * Used directly by clients that hold BFF tokens themselves (mobile). The web
 * app wraps the same endpoints in NextAuth (`apps/web/lib/auth/`).
 */

/** BFF `AccountType` values (`user-account.entity.ts`). */
export type BffAccountType = "Customer" | "Welper" | "Guardian" | "Admin";

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

/** The signed-in account as returned by login and `GET /api/users/me`. */
export interface SessionAccount {
  id: string;
  email: string;
  accountType: BffAccountType;
  status: string;
  emailVerified: boolean;
  signupCompleted?: boolean;
}

/** Mirrors the BFF `LoginResponseDto`. */
export interface LoginResponse extends AuthTokens {
  user: SessionAccount;
  profile?: { onboardingCompleted: boolean };
}

/**
 * Refresh response. The BFF may rotate the refresh token; when it doesn't,
 * keep using the current one.
 */
export interface RefreshResponse {
  accessToken: string;
  refreshToken?: string;
}

/**
 * Log in and return the BFF token pair. Unlike `user-service#login` (which the
 * web uses inside NextAuth and which drops the tokens), callers keep these.
 */
export async function loginForTokens(input: {
  email: string;
  password: string;
  preferredLocale?: "en" | "fr";
}): Promise<LoginResponse> {
  return apiClient.post<LoginResponse>("/api/auth/login", input, { skipAuth: true });
}

/** Current account for the stored access token (authenticated). */
export async function getSessionAccount(): Promise<SessionAccount> {
  return apiClient.get<SessionAccount>("/api/users/me");
}

export async function refreshTokens(refreshToken: string): Promise<RefreshResponse> {
  return apiClient.post<RefreshResponse>(
    "/api/auth/refresh",
    { refreshToken },
    { skipAuth: true },
  );
}
