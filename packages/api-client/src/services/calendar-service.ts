import { apiClient } from "../client";

const endpoint = "/api/calendar/subscription";
type Subscription = { key: string | null };

// Keep private URLs out of persisted query caches and navigation state.
export async function calendarLink(origin: string, action: "get" | "enable" | "revoke" = "get") {
  const { key } = action === "enable" ? await apiClient.post<Subscription>(endpoint)
    : action === "revoke" ? await apiClient.delete<Subscription>(endpoint)
    : await apiClient.get<Subscription>(endpoint);
  return key ? origin.replace(/\/$/, "") + "/api/calendar/visits.ics?key=" + encodeURIComponent(key) : null;
}
