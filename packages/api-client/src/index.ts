/**
 * @welpco/api-client — platform-neutral BFF client shared by web and mobile.
 *
 * Each app calls `configureApiClient()` once at startup with its base URL and
 * auth source. Service functions live under `@welpco/api-client/services/*`.
 */
export {
  apiClient,
  configureApiClient,
  ApiClientError,
  EmailVerificationRequiredError,
  EmailAlreadyVerifiedError,
} from "./client";
export type { ActingRole, AuthContext, ApiClientConfig, RequestConfig } from "./client";
export type * from "./types";
export * from "./human-verification";
export * from "./error-codes";
