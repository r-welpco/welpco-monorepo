import { useEffect, useRef, type ReactNode } from "react";
import { AppState } from "react-native";
import { useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import { useQueryClient } from "@tanstack/react-query";
import { notificationTarget } from "@welpco/domain";
import { useAuth } from "@/auth/auth-context";
import { queryKeys } from "@/data/keys";
import { useLocale } from "@/i18n";
import { encodeTarget } from "@/links/targets";
import { registerDeviceForPush } from "./push";

/** Notification ids already opened, so a re-render never opens one twice. */
const handled = new Set<string>();

type Data = Record<string, unknown> | undefined;

/**
 * Signed-in push wiring (docs/mobile-phase-4-plan.md, P-D3, P-D6):
 * - registers this phone whenever permission is granted (launch, sign-in,
 *   coming back from Settings);
 * - a push that arrives refreshes what it's about;
 * - a tapped push (warm or cold start) opens its screen through `/open`.
 */
export function PushProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const locale = useLocale();
  const { account } = useAuth();
  const accountId = account?.id;

  // Register on sign-in and whenever the app comes back (permission may have changed in Settings).
  const registeredFor = useRef<string | null>(null);
  useEffect(() => {
    if (!accountId) return;
    const register = () => {
      void registerDeviceForPush(locale).then((result) => {
        if (result === "registered") registeredFor.current = accountId;
      });
    };
    if (registeredFor.current !== accountId) register();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && registeredFor.current !== accountId) register();
    });
    return () => sub.remove();
  }, [accountId, locale]);

  // Refresh what a push is about.
  useEffect(() => {
    let sub: Notifications.EventSubscription | undefined;
    try {
      sub = Notifications.addNotificationReceivedListener((notification) => {
        const data = notification.request.content.data as Data;
        const bookingId = typeof data?.bookingId === "string" ? data.bookingId : undefined;
        void queryClient.invalidateQueries({ queryKey: queryKeys.unreadCount });
        void queryClient.invalidateQueries({ queryKey: queryKeys.notificationList });
        if (data?.category === "message") {
          void queryClient.invalidateQueries({ queryKey: queryKeys.chatInbox });
          if (bookingId) void queryClient.invalidateQueries({ queryKey: queryKeys.chatMessages(bookingId) });
          return;
        }
        void queryClient.invalidateQueries({ queryKey: queryKeys.bookingsRoot });
        if (bookingId) void queryClient.invalidateQueries({ queryKey: queryKeys.booking(bookingId) });
      });
    } catch {
      // Notifications unavailable in this runtime.
    }
    return () => sub?.remove();
  }, [queryClient]);

  // Open tapped notifications, including the one that launched the app.
  const lastResponse = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!lastResponse || lastResponse.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = lastResponse.notification.request.identifier;
    if (handled.has(id)) return;
    handled.add(id);
    const target = notificationTarget(lastResponse.notification.request.content.data as Data);
    router.push({ pathname: "/open", params: { target: encodeTarget(target) } });
  }, [lastResponse, router]);

  return <>{children}</>;
}
