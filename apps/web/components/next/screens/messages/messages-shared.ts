import { format } from "date-fns";
import type { Locale } from "date-fns";
import type { Tone } from "@/components/next/ui";
import type { useMessagesLabels } from "@/lib/i18n/use-dashboard-labels";
import type { ChatInboxItem } from "@/lib/services/communication-service";

export type MessagesLabels = ReturnType<typeof useMessagesLabels>;
export type ViewerRole = "customer" | "welper";

export function formatBookingDate(dateStr: string | null, dateLocale: Locale): string {
  if (!dateStr) return "—";
  try {
    const d = dateStr.length === 10 ? new Date(`${dateStr}T00:00:00`) : new Date(dateStr);
    return format(d, "MMM d", { locale: dateLocale });
  } catch {
    return dateStr;
  }
}

export function counterpartyName(
  item: ChatInboxItem,
  viewerRole: ViewerRole,
  labels: MessagesLabels,
): string {
  if (item.otherPartyFirstName) return item.otherPartyFirstName;
  return viewerRole === "welper"
    ? labels.counterpartyCustomer(item.otherPartyId)
    : labels.counterpartyWelper(item.otherPartyId);
}

const STATUS_TONE: Record<string, Tone> = {
  pending: "amber",
  accepted: "green",
  in_progress: "green",
  completed: "gray",
  payment_released: "green",
  cancelled: "red",
  declined: "red",
  disputed: "amber",
  no_show: "red",
};

export function bookingStatusTone(status: string): Tone {
  return STATUS_TONE[status] ?? "gray";
}

/** Booking start time as stored (`HH:mm` or `HH:mm:ss`), without the seconds. */
export function formatStartTime(time: string | null): string | null {
  if (!time) return null;
  const match = /^(\d{1,2}:\d{2})(:\d{2})?$/.exec(time);
  return match ? match[1]! : time;
}

/** "Booking #ABCD1234 · Dec 12 · 10:00" */
export function bookingLine(
  item: ChatInboxItem,
  labels: MessagesLabels,
  dateLocale: Locale,
): string {
  const time = formatStartTime(item.scheduledStartTime);
  return [
    labels.bookingRef(item.bookingId),
    formatBookingDate(item.scheduledDate, dateLocale),
    time,
  ]
    .filter(Boolean)
    .join(" · ");
}
