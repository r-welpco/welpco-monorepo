"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { format } from "date-fns";
import { Check } from "lucide-react";
import { KeyValue, LinkBtn, Page, Section, StepDot } from "@/components/next/ui";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { useBookingNewLabels } from "@/lib/i18n/use-dashboard-labels";

/** What was requested, captured at the moment the request went through. */
export interface BookingConfirmationData {
  bookingId: string;
  welperName: string;
  service: string;
  /** `yyyy-MM-dd`, as entered in the form. */
  scheduledDate: string;
  /** `HH:mm`, as entered in the form. */
  startTime: string;
  endTime: string;
  durationMinutes: number | null;
  /** Estimated job total before tax, already formatted as money. */
  estimatedTotal: string | null;
  /** One-line service address the request was sent with, when known. */
  address?: string | null;
}

type DateLocale = ReturnType<typeof useDateFnsLocale>;

function formatDay(value: string, locale: DateLocale): string {
  // Local midnight, so a date-only value does not slip a day in western time zones.
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : format(date, "PPP", { locale });
}

function formatClock(value: string, locale: DateLocale): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return value;
  return format(new Date(2000, 0, 1, Number(match[1]), Number(match[2])), "p", { locale });
}

/** "Request sent": what was requested, what happens next, and where to follow it. */
export function BookingConfirmation({ data }: { data: BookingConfirmationData }) {
  const t = useTranslations("next.bookingNew");
  const bookingLabels = useBookingNewLabels();
  const dateLocale = useDateFnsLocale();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The form is replaced in place, so take the reader to the result: focusing
  // the heading makes screen readers announce it together with its description.
  useEffect(() => {
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  const steps = [t("confirm.nextReview", { name: data.welperName }), t("confirm.nextHold"), t("confirm.nextUpdates")];

  return (
    <Page maxWidth={640}>
      <div className="nx-bn-done-head">
        <span className="nx-bn-done-mark" aria-hidden="true">
          <Check size={28} />
        </span>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="nx-h1 nx-bn-done-title"
          aria-describedby="booking-confirm-message"
        >
          {t("confirm.title")}
        </h1>
        <p id="booking-confirm-message" className="nx-lead">
          {t("confirm.message", { name: data.welperName })}
        </p>
      </div>

      <Section title={t("confirm.summaryTitle")}>
        <KeyValue label={bookingLabels.serviceLabel} value={data.service} />
        <KeyValue label={t("welperLabel")} value={data.welperName} />
        <KeyValue label={bookingLabels.dateLabel} value={formatDay(data.scheduledDate, dateLocale)} />
        <KeyValue
          label={t("confirm.timeLabel")}
          value={`${formatClock(data.startTime, dateLocale)} – ${formatClock(data.endTime, dateLocale)}`}
        />
        {data.address ? <KeyValue label={t("ready.addressLabel")} value={data.address} /> : null}
        {data.estimatedTotal !== null && data.durationMinutes !== null ? (
          <KeyValue
            label={bookingLabels.summaryEstimatedJob(
              bookingLabels.formatDuration(data.durationMinutes),
            )}
            value={bookingLabels.summaryEstimatedBeforeTax(data.estimatedTotal)}
          />
        ) : null}
      </Section>

      <Section title={t("confirm.nextTitle")}>
        <ol className="nx-bn-done-steps">
          {steps.map((step, index) => (
            <li key={step}>
              <StepDot n={index + 1} />
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </Section>

      <div className="nx-bn-done-actions">
        <LinkBtn href={`/dashboard/bookings/${encodeURIComponent(data.bookingId)}`}>
          {t("confirm.viewBooking")}
        </LinkBtn>
        <LinkBtn href="/dashboard/bookings" variant="secondary">
          {t("confirm.backToBookings")}
        </LinkBtn>
      </div>
    </Page>
  );
}
