import { useCallback, useMemo } from "react";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { customerBookingAmount, bookingStatusTone, formatCad, formatCadFromCents, bookingStatusKey } from "@welpco/domain";
import { useMessages } from "use-intl";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { localizeOfferingLabel } from "./answers";
import { formatBookingDate, formatInstant, formatTimeRange, splitDuration } from "./schedule";

/**
 * Locale-aware formatters for booking screens: status labels (web copy),
 * service name (category names translated), dates in the booking's zone,
 * durations and CAD amounts.
 */
export function useBookingFormat() {
  const locale = useLocale();
  const amountText = useTranslations("dashboard.bookings.amount");
  const tStatus = useTranslations("dashboard.bookings.displayStatus");
  const messages = useMessages();
  const t = useTranslations("mobile.bookings");
  const intlLocale = useMemo(() => dateLocale(locale), [locale]);
  const categoryNames = useMemo(
    () => (locale === "fr" ? (messages.auth.register.categoryNames as Record<string, string>) : null),
    [locale, messages],
  );

  const statusLabel = useCallback(
    (status: string, isWelper = false) => tStatus(bookingStatusKey(status, isWelper)),
    [tStatus],
  );

  const serviceName = useCallback(
    (booking: Pick<BookingItem, "offeringLabel">) =>
      localizeOfferingLabel(booking.offeringLabel, categoryNames) ?? t("serviceFallback"),
    [categoryNames, t],
  );

  const welperName = useCallback(
    (booking: Pick<BookingItem, "welperDisplayName">) => booking.welperDisplayName?.trim() || t("welperFallback"),
    [t],
  );

  const duration = useCallback(
    (minutes: number) => {
      const { hours, minutes: mins } = splitDuration(minutes);
      if (hours === 0) return t("duration.minutes", { minutes: mins });
      if (mins === 0) return t("duration.hours", { hours });
      return t("duration.hoursMinutes", { hours, minutes: mins });
    },
    [t],
  );

  return useMemo(
    () => ({
      locale,
      intlLocale,
      statusLabel,
      statusTone: bookingStatusTone,
      serviceName,
      welperName,
      duration,
      date: (booking: Pick<BookingItem, "scheduledDate">, style: "short" | "long" = "short") =>
        formatBookingDate(booking.scheduledDate, intlLocale, style) ?? t("scheduleTbd"),
      timeRange: (booking: Pick<BookingItem, "scheduledStartTime" | "scheduledEndTime">) =>
        formatTimeRange(booking.scheduledStartTime, booking.scheduledEndTime, intlLocale),
      /** An instant shown in the booking's zone. */
      instant: (iso: string | null | undefined, timeZone?: string | null, options?: Intl.DateTimeFormatOptions) =>
        formatInstant(iso, intlLocale, timeZone, options) ?? "",
      customerPrice: (booking: BookingItem) => {
        const price = customerBookingAmount(booking);
        return price && { kind: price.kind, label: amountText(price.kind), value: formatCad(price.dollars, locale) };
      },
      money: (dollars: number) => formatCad(dollars, locale),
      moneyCents: (cents: number) => formatCadFromCents(cents, locale),
    }),
    [amountText, duration, intlLocale, locale, serviceName, statusLabel, t, welperName],
  );
}

export type BookingFormat = ReturnType<typeof useBookingFormat>;
