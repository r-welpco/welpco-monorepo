"use client";

import type { Locale } from "date-fns";
import { formatDateTime, type TimelineEvent, type TimelineKey } from "./helpers";

/** What has happened to the booking so far, oldest first. */
export function BookingTimeline({
  events,
  label,
  stepLabel,
  locale,
}: {
  events: TimelineEvent[];
  label: string;
  stepLabel: (key: TimelineKey) => string;
  locale: Locale;
}) {
  return (
    <ol aria-label={label} className="nx-card nx-booking-detail-timeline">
      {events.map((event, index) => (
        <li
          key={`${event.key}-${index}`}
          className="nx-booking-detail-step"
          data-tone={event.key === "cancelled" || event.key === "declined" ? "danger" : "primary"}
        >
          <span className="nx-booking-detail-step-label">{stepLabel(event.key)}</span>
          <span className="nx-small">{formatDateTime(event.date, locale)}</span>
        </li>
      ))}
    </ol>
  );
}
