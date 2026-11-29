/**
 * Web wiring for the shared `@welpco/api-client`: base URL from env and the
 * NextAuth session as the auth source. Importing this module configures the
 * client, so every web entry point (`@/lib/services/*`) imports it first.
 */
import { configureApiClient } from "@welpco/api-client";
import { clearTokenCache, getAuthContext } from "./get-token";

configureApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000",
  getAuthContext,
  // Clear the cached token so the next getSession() runs the NextAuth JWT
  // callback, which refreshes via /api/auth/refresh.
  onUnauthorized: clearTokenCache,
});

export {
  apiClient,
  ApiClientError,
  EmailVerificationRequiredError,
  EmailAlreadyVerifiedError,
} from "@welpco/api-client";
