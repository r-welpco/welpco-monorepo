import { parseDateOnly } from "@welpco/domain";
import { useSearchParams } from "next/navigation";

export const GROUPS = ["upcoming", "past", "cancelled"] as const;
export type Group = (typeof GROUPS)[number];

/** Only carry validated list state into a visit and back. */
export function bookingQuery(group: Group, page: number) {
  const params = new URLSearchParams();
  if (group !== "upcoming") params.set("group", group);
  if (page > 1) params.set("page", String(page));
  return params.size ? `?${params}` : "";
}

export function useBookingListLocation() {
  const params = useSearchParams();
  const group = GROUPS.find(value => value === params.get("group")) ?? "upcoming";
  const value = Number(params.get("page"));
  const page = Number.isSafeInteger(value) && value > 0 ? value : 1;
  const day = params.get("calendar");
  const calendar = day && parseDateOnly(day) ? day : null;
  return { group, page, calendar, query: calendar ? `?calendar=${calendar}` : bookingQuery(group, page) };
}

export function replaceBookingList(group: Group, page: number) {
  window.history.replaceState(null, "", "/dashboard/bookings" + bookingQuery(group, page));
}
