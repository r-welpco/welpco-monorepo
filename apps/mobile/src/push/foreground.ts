/**
 * How a push shows while the app is open. A message for the conversation on
 * screen is not shown (the thread refreshes instead); everything else shows
 * as a banner.
 */
import * as Notifications from "expo-notifications";

let openBookings: string[] = [];

/** The conversation screen calls this while it's focused. */
export function setOpenChat(bookingId: string | string[] | null): void {
  openBookings = Array.isArray(bookingId) ? bookingId : bookingId ? [bookingId] : [];
}

export function isForOpenChat(data: Record<string, unknown> | undefined): boolean {
  return data?.category === "message" && typeof data.bookingId === "string" && openBookings.includes(data.bookingId);
}

let installed = false;

export function installForegroundHandler(): void {
  if (installed) return;
  installed = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async (notification) => {
        const show = !isForOpenChat(notification.request.content.data as Record<string, unknown> | undefined);
        return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
      },
    });
  } catch {
    // Not available in this runtime (e.g. Expo Go on Android): nothing to show anyway.
  }
}
