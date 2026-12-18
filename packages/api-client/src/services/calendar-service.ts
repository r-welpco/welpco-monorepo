import { apiClient } from "../client";

const endpoint = "/api/calendar/subscription";
type Subscription = { key: string | null; lastRequestedAt?: string | null };
export type CalendarSubscription = { link: string | null; lastRequestedAt: string | null };
export const calendarProviders = [
  { value: "google", label: "Google" },
  { value: "apple", label: "Apple" },
  { value: "outlook", label: "Outlook" },
] as const;
export type CalendarProvider = typeof calendarProviders[number]["value"];

// Keep private URLs out of persisted query caches and navigation state.
export async function calendarSubscription(origin: string, action: "get" | "enable" | "revoke" = "get") {
  const { key, lastRequestedAt } = action === "enable" ? await apiClient.post<Subscription>(endpoint)
    : action === "revoke" ? await apiClient.delete<Subscription>(endpoint)
    : await apiClient.get<Subscription>(endpoint);
  const link = key ? origin.replace(/\/$/, "") + "/api/calendar/visits.ics?key=" + encodeURIComponent(key) : null;
  return { link, lastRequestedAt: lastRequestedAt ?? null };
}
