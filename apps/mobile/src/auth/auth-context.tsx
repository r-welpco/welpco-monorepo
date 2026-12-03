import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { ApiClientError } from "@welpco/api-client";
import {
  getSessionAccount,
  loginForTokens,
  logout as logoutRequest,
  type SessionAccount,
} from "@welpco/api-client/services/auth-session-service";
import { beginSignup as beginSignupRequest, getSignupState } from "@welpco/api-client/services/signup-service";
import type { SignupStateDto } from "@welpco/types";
import { forgetHomeSearchLocation } from "@/features/explore/location-store";
import { useLocale } from "@/i18n";
import { onSessionExpired } from "@/lib/api";
import { onStaleSession, queryClient } from "@/lib/query-client";
import { unregisterDeviceForPush } from "@/push/push";
import { clearTokens, loadTokens, saveTokens } from "./token-store";
import { loadActingMode, resetActingMode, setActingMode, useActingMode, type ActingMode } from "./acting-role";

export type AuthStatus = "loading" | "signedOut" | "signedIn";

/** Where to go once the signed-in app opens after finishing signup. */
type AfterSignup = "verify-email" | null;

interface AuthState {
  status: AuthStatus;
  /** Null while signed out, or when signed in but the account couldn't load (offline). */
  account: SessionAccount | null;
  /** Wizard state while signup is unfinished; null once finished or signed out. */
  signupState: SignupStateDto | null;
  /** Signed in and signup finished: the main app is available. */
  signupCompleted: boolean;
  afterSignup: AfterSignup;
  signIn: (email: string, password: string) => Promise<void>;
  /** `POST /signup/begin`; stores the returned tokens. */
  beginSignup: (input: { email: string; password: string; turnstileToken?: string }) => Promise<SignupStateDto>;
  /**
   * Stores the state a step returned. select-role revokes the previous tokens
   * (authVersion bump) and returns new ones, which must be swapped in.
   */
  applySignupState: (
    state: SignupStateDto,
    tokens?: { accessToken?: string; refreshToken?: string },
  ) => Promise<void>;
  /** Call after `finishSignup()` succeeds: reloads the account, which opens the main app. */
  completeSignup: () => Promise<void>;
  clearAfterSignup: () => void;
  markEmailVerified: () => void;
  /**
   * Re-reads the account (and wizard state if signup is unfinished). Used when
   * the BFF says the session's view is stale, e.g. 403 SIGNUP_COMPLETION_REQUIRED
   * or after verifying the email elsewhere. Resolves false when it couldn't load.
   */
  refreshSession: () => Promise<boolean>;
  /**
   * Which side of the app is showing: always "customer" for customer
   * accounts; a Welper account's stored mode otherwise (Phase 3, W-D2).
   */
  mode: ActingMode;
  /** True for Welper accounts, which can switch modes. */
  canSwitchMode: boolean;
  /** Switch a Welper account's mode; clears cached data so screens refetch in the new role. */
  switchMode: (next: ActingMode) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [account, setAccount] = useState<SessionAccount | null>(null);
  const [signupState, setSignupState] = useState<SignupStateDto | null>(null);
  const [afterSignup, setAfterSignup] = useState<AfterSignup>(null);

  const reset = useCallback(() => {
    // Drop every cached query so the next account never sees this one's data.
    queryClient.clear();
    forgetHomeSearchLocation();
    void resetActingMode();
    setAccount(null);
    setSignupState(null);
    setAfterSignup(null);
    setStatus("signedOut");
  }, []);

  /** Loads the account and, if signup is unfinished, its wizard state. */
  const loadSession = useCallback(async (known?: SessionAccount) => {
    const me = known ?? (await getSessionAccount());
    setAccount(me);
    setSignupState(me.signupCompleted ? null : await getSignupState());
    setStatus("signedIn");
  }, []);

  // Restore the session on launch. The first request also exercises refresh
  // if the stored access token has expired.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await loadActingMode();
      if (!(await loadTokens())) {
        if (!cancelled) setStatus("signedOut");
        return;
      }
      try {
        if (!cancelled) await loadSession();
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiClientError && error.statusCode === 401) {
          await clearTokens();
          reset();
        } else {
          // Offline / BFF unreachable: keep the session, load the account later.
          setStatus("signedIn");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadSession, reset]);

  useEffect(() => onSessionExpired(reset), [reset]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const response = await loginForTokens({ email: email.trim(), password, preferredLocale: locale });
      await saveTokens({ accessToken: response.accessToken, refreshToken: response.refreshToken });
      await loadSession(response.user);
    },
    [loadSession, locale],
  );

  const beginSignup = useCallback<AuthState["beginSignup"]>(
    async ({ email, password, turnstileToken }) => {
      const response = await beginSignupRequest({
        email: email.trim(),
        password,
        preferredLocale: locale,
        ...(turnstileToken ? { turnstileToken } : {}),
      });
      await saveTokens({ accessToken: response.accessToken, refreshToken: response.refreshToken });
      setSignupState(response.signupState);
      setAccount(await getSessionAccount());
      setStatus("signedIn");
      return response.signupState;
    },
    [locale],
  );

  const applySignupState = useCallback<AuthState["applySignupState"]>(async (state, tokens) => {
    if (tokens?.accessToken && tokens.refreshToken) {
      await saveTokens({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
    }
    setSignupState(state);
  }, []);

  const completeSignup = useCallback(async () => {
    const me = await getSessionAccount();
    setAfterSignup(me.emailVerified ? null : "verify-email");
    setSignupState(null);
    setAccount(me);
  }, []);

  const markEmailVerified = useCallback(() => {
    setAccount((prev) => (prev ? { ...prev, emailVerified: true } : prev));
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      await loadSession();
      return true;
    } catch (error) {
      if (error instanceof ApiClientError && error.statusCode === 401) {
        await clearTokens();
        reset();
      }
      // Offline: keep what we have.
      return false;
    }
  }, [loadSession, reset]);

  // Started offline: the session is kept without its account. Load it when the app comes back.
  const accountMissing = status === "signedIn" && !account;
  useEffect(() => {
    if (!accountMissing) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshSession();
    });
    return () => sub.remove();
  }, [accountMissing, refreshSession]);

  useEffect(() => onStaleSession(() => void refreshSession()), [refreshSession]);

  const signOut = useCallback(async () => {
    // While the session is still valid, so the BFF knows whose phone this was.
    await unregisterDeviceForPush();
    // End the session on the server too, so a copied token stops working.
    // Not awaited: signing out must work offline and never wait on the network.
    const tokens = await loadTokens();
    if (tokens) void logoutRequest(tokens.refreshToken).catch(() => undefined);
    await clearTokens();
    reset();
  }, [reset]);

  const storedMode = useActingMode();
  const canSwitchMode = account?.accountType === "Welper";
  const mode: ActingMode = canSwitchMode ? storedMode : "customer";

  const switchMode = useCallback(async (next: ActingMode) => {
    // Drop the other side's data before the new mode is visible: a screen
    // that mounts as soon as the mode flips (e.g. a link opened in the other
    // mode) must fetch into the live cache, not one that's about to be cleared.
    await queryClient.cancelQueries();
    queryClient.clear();
    await setActingMode(next);
  }, []);

  const signupCompleted =
    status === "signedIn" && (account?.signupCompleted ?? signupState?.signupCompleted ?? true);

  const value = useMemo<AuthState>(
    () => ({
      status,
      account,
      signupState,
      signupCompleted,
      afterSignup,
      signIn,
      beginSignup,
      applySignupState,
      completeSignup,
      clearAfterSignup: () => setAfterSignup(null),
      markEmailVerified,
      refreshSession,
      mode,
      canSwitchMode,
      switchMode,
      signOut,
    }),
    [
      status,
      account,
      signupState,
      signupCompleted,
      afterSignup,
      signIn,
      beginSignup,
      applySignupState,
      completeSignup,
      markEmailVerified,
      refreshSession,
      mode,
      canSwitchMode,
      switchMode,
      signOut,
    ],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthState {
  const value = use(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}
