# @welpco/api-client

> Last verified: 2026-11-06 · generated from implementation

Platform-neutral client for the BFF, shared by `apps/web` and the planned mobile app (see `docs/mobile-app-plan.md`). It has no React or Next.js dependency.

| | |
|---|---|
| Package name | `@welpco/api-client` |
| Location | `packages/api-client/` |
| Entry points | `.` → `src/index.ts` (client, errors, types) · `./types` → `src/types.ts` · `./services/*` → `src/services/*.ts`. Consumed as TS source (Turbopack and Metro compile workspace packages). |
| Consumers | `apps/web`, through its own `lib/api/client.ts` and `lib/services/*.ts` re-export files. `apps/mobile`, configured in `src/lib/api.ts` with SecureStore tokens and single-flight refresh on 401. |

## Configuration

Each app calls `configureApiClient()` once before any request:

```ts
configureApiClient({
  baseUrl: "http://localhost:3000",
  getAuthContext: async () => ({ token, actingRole }), // actingRole → X-Welpco-Role
  onUnauthorized: async () => { /* drop cache / refresh tokens */ },
});
```

- If `apiClient` is used before configuration, it throws `@welpco/api-client is not configured`.
- On a 401 from an authenticated request, the client calls `onUnauthorized()` once and retries. A second 401 throws `ApiClientError("Session expired…", 401)`.
- **Web wiring:** `apps/web/lib/api/client.ts` reads the base URL from `NEXT_PUBLIC_API_URL` and the token from the NextAuth session (`lib/api/get-token.ts`), and passes `clearTokenCache` as `onUnauthorized`. Every `apps/web/lib/services/*.ts` file imports it before re-exporting the shared service, so web imports stay `@/lib/services/*`.

## Contents

- `src/client.ts`: `apiClient` (`get/post/put/patch/delete`, `skipAuth`, `params`, 30s timeout), plus `ApiClientError`, `EmailVerificationRequiredError` (403 `EMAIL_VERIFICATION_REQUIRED`), and `EmailAlreadyVerifiedError`.
- `src/types.ts`: API/domain types (`User`, `WelperProfile`, `SearchServicesResponse`, …). Web's `@/types` re-exports them.
- `src/services/`: one module per area (booking, payment, communication, notification, signup, profile, portfolio, dispute, job-posting, …).
- `src/services/auth-session-service.ts`: `loginForTokens`, `refreshTokens` and `getSessionAccount`, for clients that hold the BFF tokens themselves (mobile). Web keeps using NextAuth.

## Platform-specific code stays in the apps

- **Image re-encoding before portfolio upload.** The package exports `uploadPreparedPortfolioPhoto({ blob })`, which takes an already metadata-stripped JPEG. Web does the canvas re-encode in `apps/web/lib/media/reencode-image.ts`, and `uploadPortfolioPhoto({ file })` in `apps/web/lib/services/portfolio-service.ts` combines the two. Mobile will use a native image manipulator.
- **Service-question translations.** The package defines the `ServiceQuestionCopy` type. Web builds it from next-intl in `lib/i18n/service-question-copy.ts`.
