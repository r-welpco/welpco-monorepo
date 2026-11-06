import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiClientError } from "@welpco/api-client";
import {
  getSessionAccount,
  loginForTokens,
  type SessionAccount,
} from "@welpco/api-client/services/auth-session-service";
import { onSessionExpired } from "@/lib/api";
import { clearTokens, loadTokens, saveTokens } from "./token-store";

type AuthStatus = "loading" | "signedOut" | "signedIn";

interface AuthState {
  status: AuthStatus;
  /** Null while signed out, or when signed in but the account couldn't load (offline). */
  account: SessionAccount | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [account, setAccount] = useState<SessionAccount | null>(null);

  // Restore the session on launch. The first authenticated request also
  // exercises refresh if the stored access token has expired.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const tokens = await loadTokens();
      if (!tokens) {
        if (!cancelled) setStatus("signedOut");
        return;
      }
      try {
        const me = await getSessionAccount();
        if (!cancelled) {
          setAccount(me);
          setStatus("signedIn");
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiClientError && error.statusCode === 401) {
          await clearTokens();
          setStatus("signedOut");
        } else {
          // Offline / BFF unreachable: keep the session, load the account later.
          setStatus("signedIn");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () =>
      onSessionExpired(() => {
        setAccount(null);
        setStatus("signedOut");
      }),
    [],
  );

  const signIn = useCallback(async (email: string, password: string) => {
    const response = await loginForTokens({ email: email.trim(), password });
    await saveTokens({
      accessToken: response.accessToken,
      refreshToken: response.refreshToken,
    });
    setAccount(response.user);
    setStatus("signedIn");
  }, []);

  const signOut = useCallback(async () => {
    await clearTokens();
    setAccount(null);
    setStatus("signedOut");
  }, []);

  const value = useMemo(
    () => ({ status, account, signIn, signOut }),
    [status, account, signIn, signOut],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthState {
  const value = use(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}
