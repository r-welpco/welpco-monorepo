import type { IconName } from "@welpco/ui-native";

/** Icon per notification category; anything unknown gets the bell. */
const ICONS: Record<string, IconName> = {
  booking: "calendar-outline",
  message: "chatbubble-outline",
  payment: "card-outline",
  review: "star-outline",
  dispute: "alert-circle-outline",
  job: "briefcase-outline",
};

export function notificationIcon(category: string): IconName {
  return ICONS[category] ?? "notifications-outline";
}
