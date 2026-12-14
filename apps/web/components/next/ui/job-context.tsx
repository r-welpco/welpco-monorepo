"use client";

import { useTranslations } from "next-intl";
import { formatClockRange, formatDay, parseDay } from "@/components/next/lib/clock";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { useWelperBookingsLabels } from "@/lib/i18n/use-dashboard-labels";
import type { BookingItem } from "@/lib/services/booking-service";
import { PastDate } from "./past-date";

/** Only show amounts supplied on this booking. A customer total is never a pay estimate. */
export function RequestAmount({ booking }: { booking: BookingItem }) {
  const t = useTranslations("next.bookings");
  const labels = useWelperBookingsLabels();
  const earned = booking.welperEarningsCents;
  const estimated = booking.welperEstimatedEarningsCents;
  const cents = earned ?? estimated;
  const amount = cents != null ? cents / 100 : booking.totalPrice;
  if (amount == null) return null;
  return (
    <span className="nx-job-amount">
      <span>{earned != null ? t("youEarn") : estimated != null ? t("estEarn") : t("total")}</span>
      <span>{labels.formatCurrency(amount)}</span>
    </span>
  );
}

export function JobContext({ booking, welper }: { booking?: BookingItem; welper: boolean }) {
  const t = useTranslations("next.bookings");
  const categoryName = useCategoryDisplayName();
  const locale = useDateFnsLocale();
  if (!booking) return null;
  const person = welper ? booking.customerFirstName : booking.welperDisplayName;
  const service = booking.offeringLabel?.split(" · ").map(part => categoryName(part.trim())).join(" · ");
  const date = parseDay(booking.scheduledDate);
  const time = formatClockRange(booking.scheduledStartTime, booking.scheduledEndTime, locale);
  return (
    <span className="nx-job-context">
      <strong>{[person, service || t("serviceFallback")].filter(Boolean).join(" · ")}</strong>
      <span>{[date ? formatDay(date, locale) : t("dateTbd"), time].filter(Boolean).join(" · ")}</span>
      {booking.status === "pending" ? <PastDate value={booking.scheduledDate} /> : null}
      {welper && booking.status === "pending" ? <RequestAmount booking={booking} /> : null}
    </span>
  );
}
