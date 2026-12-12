export {};

/** Deduped refresh promise for NextAuth JWT callback (see lib/auth/config.ts). */
type WelpcoRefreshResult = { accessToken?: string; refreshToken?: string } | null | undefined;

declare global {
  var __welpcoRefreshByUserKey: Map<string, Promise<WelpcoRefreshResult>> | undefined;
}
