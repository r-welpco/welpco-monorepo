/**
 * Mobile wiring for the shared `@welpco/api-client`. Imported once from the
 * root layout, before any screen renders.
 */
import { ApiClientError, configureApiClient } from "@welpco/api-client";
import { refreshTokens } from "@welpco/api-client/services/auth-session-service";
import { clearTokens, loadTokens, saveTokens } from "@/auth/token-store";
import { loadActingMode } from "@/auth/acting-role";
import { API_URL } from "./config";

type Listener = () => void;
const sessionExpiredListeners = new Set<Listener>();

/** Notified when the refresh token is rejected and the session is cleared. */
export function onSessionExpired(listener: Listener): () => void {
  sessionExpiredListeners.add(listener);
  return () => sessionExpiredListeners.delete(listener);
}

async function refreshSession(): Promise<void> {
  const current = await loadTokens();
  if (!current) return;
  try {
    const next = await refreshTokens(current.refreshToken);
    await saveTokens({
      accessToken: next.accessToken,
      refreshToken: next.refreshToken ?? current.refreshToken,
    });
  } catch (error) {
    // Only a BFF rejection ends the session. Network failures (statusCode 0)
    // keep the tokens so the user isn't logged out by a flaky connection.
    if (error instanceof ApiClientError && error.statusCode && error.statusCode >= 400) {
      await clearTokens();
      sessionExpiredListeners.forEach((listener) => listener());
    }
  }
}

// Concurrent 401s share one refresh request.
let refreshInFlight: Promise<void> | null = null;

configureApiClient({
  baseUrl: API_URL,
  async getAuthContext() {
    const [tokens, mode] = await Promise.all([loadTokens(), loadActingMode()]);
    // A Welper account in customer mode sends X-Welpco-Role: customer
    // (downgrade only; the BFF ignores it for other accounts). Otherwise the
    // BFF uses the account's own role.
    return { token: tokens?.accessToken ?? null, actingRole: mode === "customer" ? "customer" : null };
  },
  onUnauthorized() {
    refreshInFlight ??= refreshSession().finally(() => {
      refreshInFlight = null;
    });
    return refreshInFlight;
  },
});
