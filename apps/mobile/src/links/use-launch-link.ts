import { useEffect, useRef, useState } from "react";
import * as Linking from "expo-linking";
import { useRootNavigationState, useRouter } from "expo-router";
import { parseAppLink, type AppLinkTarget } from "@welpco/domain";
import type { AuthStatus } from "@/auth/auth-context";
import { encodeTarget, setPendingLink } from "./targets";

/**
 * Opens the link that launched the app (docs/mobile-phase-4-plan.md, P-D6).
 *
 * The usual case: the link is read while the session is still restoring, so
 * it's parked and the entry point (`app/index.tsx`) redirects to it instead of
 * the home tab, after sign-in if needed. If the session was already known by
 * the time the link was read, it's opened directly.
 */
export function useLaunchLink(status: AuthStatus): void {
  const router = useRouter();
  const navigationReady = !!useRootNavigationState()?.key;
  const [target, setTarget] = useState<AppLinkTarget | null | undefined>(undefined);
  const statusWhenRead = useRef<AuthStatus | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    Linking.getInitialURL()
      .then((url) => {
        const parsed = url ? parseAppLink(url) : null;
        statusWhenRead.current = status;
        if (parsed && status === "loading") {
          setPendingLink(parsed);
          handled.current = true;
        }
        setTarget(parsed);
      })
      .catch(() => setTarget(null));
    // Read once, at launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (handled.current || !target || status === "loading" || !navigationReady) return;
    handled.current = true;
    if (status !== "signedIn") {
      setPendingLink(target);
      return;
    }
    router.push({ pathname: "/open", params: { target: encodeTarget(target) } });
  }, [navigationReady, router, status, target]);
}
