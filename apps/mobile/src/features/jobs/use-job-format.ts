import { useCallback, useMemo } from "react";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { useTranslations } from "@/i18n";
import { formatServiceAddress } from "@/features/bookings/answers";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { checkInWindow, minutesUntil } from "./check-in";
import { welperNextStep, type JobStep } from "./next-step";

/**
 * Booking formatters (status, dates in the job's zone, CAD) plus the
 * Welper-side bits: customer name, city and check-in copy.
 */
export function useJobFormat() {
  const format = useBookingFormat();
  const t = useTranslations("mobile.jobs");

  const customerName = useCallback(
    (booking: Pick<BookingItem, "customerFirstName">) => booking.customerFirstName?.trim() || t("customerFallback"),
    [t],
  );

  /** "Wed, Nov 12 · 2:00 – 5:00 p.m." */
  const when = useCallback(
    (booking: BookingItem) => [format.date(booking), format.timeRange(booking)].filter(Boolean).join(" · "),
    [format],
  );

  const city = useCallback((booking: Pick<BookingItem, "address">) => {
    const address = booking.address;
    return address?.city?.trim() || formatServiceAddress(address).line2 || null;
  }, []);

  /** "1:00 p.m." today, else "Thu, Nov 12, 1:00 p.m." — in the job's zone. */
  const at = useCallback(
    (ms: number, zone: string | null | undefined, now: number = Date.now()) => {
      const sameDay =
        format.instant(new Date(ms).toISOString(), zone, { year: "numeric", month: "numeric", day: "numeric" }) ===
        format.instant(new Date(now).toISOString(), zone, { year: "numeric", month: "numeric", day: "numeric" });
      return format.instant(
        new Date(ms).toISOString(),
        zone,
        sameDay
          ? { hour: "numeric", minute: "2-digit" }
          : { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
      );
    },
    [format],
  );

  return useMemo(() => ({ ...format, customerName, when, city, at }), [at, city, customerName, format, when]);
}

export type JobFormat = ReturnType<typeof useJobFormat>;

/** Check-in hint for an accepted job: open now, opens at…, or no schedule. Null for other statuses. */
export function useCheckInCopy(format: JobFormat) {
  const t = useTranslations("mobile.jobs.checkIn");
  return useCallback(
    (booking: BookingItem, now: number): { open: boolean; text: string; opensAt: number | null } | null => {
      const window = checkInWindow(booking, now);
      if (!window) return null;
      if (window.state === "open") return { open: true, text: t("openHint"), opensAt: null };
      if (window.state === "unavailable") return { open: false, text: t("unscheduled"), opensAt: null };
      const minutes = minutesUntil(window.opensAt, now);
      const time = format.at(window.opensAt, booking.timezoneName, now);
      return {
        open: false,
        // Within a day, a live countdown; further out, just the date and time.
        text:
          minutes < 24 * 60
            ? t("opensAtCountdown", { time, countdown: format.duration(minutes) })
            : t("opensAt", { time }),
        opensAt: window.opensAt,
      };
    },
    [format, t],
  );
}

export interface JobStepCopy extends JobStep {
  title: string;
  body: string;
}

/** Status hero copy: what's happening and what the Welper does next. */
export function useJobStepCopy(format: JobFormat) {
  const t = useTranslations("mobile.jobs.nextStep");
  const checkIn = useCheckInCopy(format);
  return useCallback(
    (booking: BookingItem, now: number): JobStepCopy => {
      const step = welperNextStep(booking, now);
      const name = format.customerName(booking);
      let body = t(`${step.key}.body`, { name });
      if (step.key === "checkInLater") body = checkIn(booking, now)?.text ?? body;
      return { ...step, title: t(`${step.key}.title`, { name }), body };
    },
    [checkIn, format, t],
  );
}

/** One labelled amount for the pending request, detail and acceptance prompt. */
export function useRequestAmount(format: JobFormat) {
  const t = useTranslations("mobile.jobs.requests");
  return useCallback((booking: BookingItem) => {
    const earned = booking.welperEarningsCents;
    const cents = earned != null && earned > 0 ? earned : booking.welperEstimatedEarningsCents;
    if (cents != null) return { label: t("earnCaption"), value: format.moneyCents(cents) };
    if (booking.totalPrice != null && booking.totalPrice > 0) {
      return { label: t("totalCaption"), value: format.money(booking.totalPrice) };
    }
    return null;
  }, [format, t]);
}

export function jobSummary(booking: BookingItem, format: JobFormat) {
  return [format.customerName(booking), format.serviceName(booking), format.when(booking)].filter(Boolean).join(" · ");
}
