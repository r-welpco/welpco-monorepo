import { useCallback } from "react";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { useTranslations } from "@/i18n";
import { formatInstantTime } from "./schedule";
import { holdLine, nextStep, type NextStep } from "./status";
import type { BookingFormat } from "./use-booking-format";

export interface StatusCopy extends NextStep {
  title: string;
  body: string;
}

/** Status hero copy: what's happening, what's next, what the customer needs to do. */
export function useStatusCopy(format: BookingFormat) {
  const t = useTranslations("mobile.bookings.nextStep");
  return useCallback(
    (booking: BookingItem): StatusCopy => {
      const step = nextStep(booking);
      const name = format.welperName(booking);
      const zone = booking.timezoneName;
      const date = (iso: string | null | undefined) =>
        format.instant(iso, zone, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      let title: string;
      let body: string;

      switch (step.key) {
        case "inProgress": {
          const time = formatInstantTime(booking.checkedInAt, format.intlLocale, zone);
          title = t("inProgress.title", { name });
          body = time ? t("inProgressSince.body", { time }) : t("inProgress.body");
          break;
        }
        case "completedAwaitingCapture":
          title = t("completedAwaitingCapture.title");
          body = booking.captureEligibleAt
            ? t("completedAwaitingCapture.body", { date: date(booking.captureEligibleAt) })
            : t("completedAwaitingCaptureNoDate.body");
          break;
        case "cancelledWithFee":
          title = t("cancelledWithFee.title");
          body = t("cancelledWithFee.body", { amount: format.moneyCents(booking.cancellationFeeCents ?? 0) });
          break;
        default:
          title = t(`${step.key}.title`, { name });
          body = t(`${step.key}.body`, { name });
      }

      if (step.deadlineAt) body = `${body} ${t("holdDeadline", { date: date(step.deadlineAt) })}`;
      return { ...step, title, body };
    },
    [format, t],
  );
}

/** The payment line under the price section. */
export function useHoldLineCopy(format: BookingFormat) {
  const t = useTranslations("mobile.bookings.hold");
  const tWeb = useTranslations("dashboard.bookingsDetail.customer.payment");
  return useCallback(
    (booking: BookingItem): string | null => {
      const line = holdLine(booking);
      if (!line) return null;
      const date = format.instant(line.at, booking.timezoneName, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      switch (line.key) {
        case "captured":
          return tWeb("captured");
        case "failed":
          return tWeb("failed");
        case "scheduled":
          return t("scheduled", { date });
        case "authorizedUntil":
          return t("authorizedUntil", { date });
        default:
          return t(line.key);
      }
    },
    [format, t, tWeb],
  );
}
