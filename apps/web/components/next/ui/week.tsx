"use client";

import { useId, useState } from "react";
import {
  formatDaySlots,
  hasInteractiveSchedule,
  type WeeklyAvailabilityDisplayLabels,
  type WeeklyAvailabilitySummary,
} from "@welpco/ui/platform";

import "./week.css";

/**
 * A Welper's week at a glance: seven day pills, Monday first. A day with
 * hours is a button; choosing it shows those hours on the line below.
 */
export function WeekStrip({
  availability,
  labels,
  locale = "en",
  showLabel = true,
}: {
  availability?: WeeklyAvailabilitySummary | null;
  labels: WeeklyAvailabilityDisplayLabels;
  locale?: string;
  showLabel?: boolean;
}) {
  const hoursId = useId();
  const [openDay, setOpenDay] = useState<number | null>(null);
  if (!availability) return null;

  if (availability.adHocOnly || !availability.days.some(Boolean)) {
    return (
      <div className="nx-week">
        {showLabel ? <span className="nx-week-label">{labels.label}</span> : null}
        <span className="nx-muted">{availability.adHocOnly ? labels.adHocOnly : labels.noSlots}</span>
      </div>
    );
  }

  const schedule = availability.schedule ?? [];
  const interactive = hasInteractiveSchedule(availability);
  const activeNames = labels.dayNames.filter((_, index) => availability.days[index]);
  const summary = `${labels.label}: ${activeNames.length > 0 ? activeNames.join(", ") : labels.unavailable}`;
  const openSlots = openDay != null ? (schedule[openDay]?.slots ?? []) : [];

  return (
    <div className="nx-week">
      {showLabel ? <span className="nx-week-label">{labels.label}</span> : null}
      <div className="nx-week-days" role="group" aria-label={summary}>
        {availability.days.map((active, index) => {
          const slots = schedule[index]?.slots ?? [];
          const canOpen = interactive && active && slots.length > 0;
          const letter = labels.dayLetters[index];
          const dayName = labels.dayNames[index] ?? "";
          if (!canOpen) {
            return (
              <span key={dayName} className="nx-week-day" data-on={active} aria-hidden>
                {letter}
              </span>
            );
          }
          const open = openDay === index;
          return (
            <button
              key={dayName}
              type="button"
              className="nx-week-day"
              data-on="true"
              data-open={open}
              aria-label={labels.viewTimesAria(dayName)}
              aria-expanded={open}
              aria-controls={hoursId}
              onClick={() => setOpenDay(open ? null : index)}
            >
              <span aria-hidden>{letter}</span>
            </button>
          );
        })}
      </div>
      <span id={hoursId} className="nx-week-hours" aria-live="polite">
        {openDay != null && openSlots.length > 0 ? (
          <>
            <span className="nx-strong">{labels.dayNames[openDay]}</span>
            {" · "}
            {formatDaySlots(openSlots, locale)}
          </>
        ) : null}
      </span>
    </div>
  );
}

/** The whole week with its hours, one row per day (booking). */
export function WeekTable({
  availability,
  labels,
  locale = "en",
}: {
  availability: WeeklyAvailabilitySummary;
  labels: WeeklyAvailabilityDisplayLabels;
  locale?: string;
}) {
  if (availability.adHocOnly || !availability.days.some(Boolean)) {
    return (
      <div className="nx-week">
        <span className="nx-week-label">{labels.label}</span>
        <span className="nx-muted">{availability.adHocOnly ? labels.adHocOnly : labels.noSlots}</span>
      </div>
    );
  }
  const schedule = availability.schedule ?? [];
  return (
    <div className="nx-week">
      <span className="nx-week-label">{labels.label}</span>
      <table className="nx-week-table">
        <thead className="nx-sr">
          <tr>
            <th scope="col">{labels.dayColumn}</th>
            <th scope="col">{labels.hoursColumn}</th>
          </tr>
        </thead>
        <tbody>
          {labels.dayNames.map((dayName, index) => {
            const slots = schedule[index]?.slots ?? [];
            const has = slots.length > 0;
            return (
              <tr key={dayName} data-on={has}>
                <th scope="row">{dayName}</th>
                <td>{has ? formatDaySlots(slots, locale) : labels.unavailable}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
