import { AppState, Platform, type AppStateStatus } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { focusManager, MutationCache, onlineManager, QueryCache, QueryClient } from "@tanstack/react-query";
import { API_ERROR_CODES, apiErrorCode } from "@welpco/api-client";

/**
 * Called when the BFF says the session's view of the account is stale
 * (403 SIGNUP_COMPLETION_REQUIRED). The auth provider registers a handler that
 * re-reads the account so routing follows the server.
 */
let staleSessionHandler: (() => void) | null = null;
export function onStaleSession(handler: () => void): () => void {
  staleSessionHandler = handler;
  return () => {
    if (staleSessionHandler === handler) staleSessionHandler = null;
  };
}

function handleGlobalError(error: unknown) {
  if (apiErrorCode(error) === API_ERROR_CODES.signupCompletionRequired) staleSessionHandler?.();
}

/** One client for the app. Mutations surface errors to the screen; no silent retries. */
export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleGlobalError }),
  mutationCache: new MutationCache({ onError: handleGlobalError }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Don't retry client errors (4xx); retry once for network/5xx.
      retry: (failureCount, error) => {
        const status = (error as { statusCode?: number } | null)?.statusCode;
        if (typeof status === "number" && status >= 400 && status < 500) return false;
        return failureCount < 1;
      },
    },
    mutations: { retry: false },
  },
});

// Refetch stale queries when the app comes back to the foreground.
function onAppStateChange(status: AppStateStatus) {
  if (Platform.OS !== "web") focusManager.setFocused(status === "active");
}
AppState.addEventListener("change", onAppStateChange);

// Pause queries while offline; resume and refetch when the connection returns.
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => {
    setOnline(state.isConnected !== false && state.isInternetReachable !== false);
  }),
);
