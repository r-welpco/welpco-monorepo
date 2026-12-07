import { formatClock, formatDay } from "@/components/next/lib/clock";
import type { Locale } from "date-fns";
import { useTranslations } from "next-intl";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import type { useMessagesLabels } from "@/lib/i18n/use-dashboard-labels";
import type { ChatInboxItem } from "@/lib/services/communication-service";

export type MessagesLabels = ReturnType<typeof useMessagesLabels>;
export type ViewerRole = "customer" | "welper";

export function formatBookingDate(dateStr: string | null, dateLocale: Locale): string {
  if (!dateStr) return "—";
  try {
    const d = dateStr.length === 10 ? new Date(`${dateStr}T00:00:00`) : new Date(dateStr);
    return Number.isNaN(d.getTime()) ? dateStr : formatDay(d, dateLocale, { short: true });
  } catch {
    return dateStr;
  }
}

/** Words for a conversation that never show an internal id. */
export interface MessagesText {
  /** Translated service of a booking ("Pet Care · Dog Walks"), or the word "Booking". */
  service: (offeringLabel: string | null | undefined) => string;
  /** "Your customer" / "Your Welper", for when the other person's name is unknown. */
  otherPartyFallback: (myRole: ViewerRole) => string;
}

export function useMessagesText(): MessagesText {
  const t = useTranslations("next.messages");
  const categoryName = useCategoryDisplayName();
  return {
    // The API sends the English taxonomy label ("Care · Babysitter").
    service: (offeringLabel) =>
      offeringLabel
        ?.split(" · ")
        .map((part) => categoryName(part.trim()))
        .filter(Boolean)
        .join(" · ") || t("booking"),
    otherPartyFallback: (myRole) => (myRole === "welper" ? t("yourCustomer") : t("yourWelper")),
  };
}

export function counterpartyName(
  item: ChatInboxItem,
  viewerRole: ViewerRole,
  text: MessagesText,
): string {
  const name = item.otherPartyDisplayName?.trim() || item.otherPartyFirstName?.trim();
  if (name) return name;
  // An account can be on either side of different bookings.
  return text.otherPartyFallback(item.myRole ?? viewerRole);
}

/** Booking start time as stored (`HH:mm` or `HH:mm:ss`), without the seconds. */
export function formatStartTime(time: string | null): string | null {
  if (!time) return null;
  const match = /^(\d{1,2}:\d{2})(:\d{2})?$/.exec(time);
  return match ? match[1]! : time;
}

/** "Sat, Dec 12 · 10:00 AM", or null when the booking has no date yet. */
export function bookingWhen(
  booking: Pick<ChatInboxItem, "scheduledDate" | "scheduledStartTime">,
  dateLocale: Locale,
): string | null {
  const parts = [
    booking.scheduledDate ? formatBookingDate(booking.scheduledDate, dateLocale) : null,
    booking.scheduledStartTime ? formatClock(booking.scheduledStartTime, dateLocale) : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** "Pet Care · Dog Walks · Dec 12 · 10:00" ("Booking · …" when the service is unknown). */
export function bookingLine(
  booking: Pick<ChatInboxItem, "offeringLabel" | "scheduledDate" | "scheduledStartTime">,
  text: MessagesText,
  dateLocale: Locale,
): string {
  return [text.service(booking.offeringLabel), bookingWhen(booking, dateLocale)]
    .filter(Boolean)
    .join(" · ");
}
