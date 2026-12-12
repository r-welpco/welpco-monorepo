"use client";

import { useTranslations } from "next-intl";
import { Repeat } from "lucide-react";
import { Chips, Input } from "@/components/next/ui";

export type RepeatEvery = "none" | "1" | "2";
export type RepeatEnds = "open" | "4" | "8" | "12" | "date";

export interface RepeatValue {
  every: RepeatEvery;
  ends: RepeatEnds;
  /** `yyyy-MM-dd`, used when `ends` is "date". */
  endDate: string;
}

export const NO_REPEAT: RepeatValue = { every: "none", ends: "open", endDate: "" };

function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, (month ?? 1) - 1, (day ?? 1) + days)).toISOString().slice(0, 10);
}

/** The first day an end date may be: it has to leave room for a second visit. */
export function earliestRepeatEnd(scheduledDate: string, every: RepeatEvery): string | null {
  if (!scheduledDate || every === "none") return null;
  return addDays(scheduledDate, Number(every) * 7);
}

/** What the series endpoint needs, or null for a one-time booking. */
export function repeatPayload(
  value: RepeatValue,
): { intervalWeeks: 1 | 2; maxVisits?: number; endDate?: string } | null {
  if (value.every === "none") return null;
  const intervalWeeks = value.every === "2" ? 2 : 1;
  if (value.ends === "date") return { intervalWeeks, endDate: value.endDate };
  if (value.ends === "open") return { intervalWeeks };
  return { intervalWeeks, maxVisits: Number(value.ends) };
}

/** "Does this repeat?" under the day and time, for bookings made directly with a Welper. */
export function RepeatSection({
  value,
  onChange,
  scheduledDate,
  welperName,
  promoActive,
  error,
}: {
  value: RepeatValue;
  onChange: (value: RepeatValue) => void;
  scheduledDate: string;
  welperName: string;
  promoActive: boolean;
  error: string | null;
}) {
  const t = useTranslations("next.bookingNew.repeat");
  const repeating = value.every !== "none";
  const minEnd = earliestRepeatEnd(scheduledDate, value.every);

  return (
    <div className="nx-bn-repeat">
      <span className="nx-when-row-label nx-bn-repeat-title">
        <Repeat size={16} aria-hidden="true" />
        {t("title")}
      </span>
      <Chips
        label={t("title")}
        value={value.every}
        onChange={(every) => onChange({ ...value, every })}
        options={[
          { value: "none", label: t("once") },
          { value: "1", label: t("weekly") },
          { value: "2", label: t("biweekly") },
        ]}
      />
      {repeating ? (
        <>
          <span className="nx-when-row-label">{t("endsTitle")}</span>
          <Chips
            label={t("endsTitle")}
            value={value.ends}
            onChange={(ends) => onChange({ ...value, ends })}
            options={[
              { value: "open", label: t("endsOpen") },
              { value: "4", label: t("endsAfter", { count: 4 }) },
              { value: "8", label: t("endsAfter", { count: 8 }) },
              { value: "12", label: t("endsAfter", { count: 12 }) },
              { value: "date", label: t("endsOnDate") },
            ]}
          />
          {value.ends === "date" ? (
            <div className="nx-field nx-bn-repeat-date">
              <label htmlFor="booking-repeat-end" className="nx-label">
                {t("endDateLabel")}
              </label>
              <Input
                id="booking-repeat-end"
                type="date"
                value={value.endDate}
                min={minEnd ?? undefined}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "booking-repeat-error" : undefined}
                onChange={(event) => onChange({ ...value, endDate: event.target.value })}
              />
            </div>
          ) : null}
          {error ? (
            <span id="booking-repeat-error" role="alert" className="nx-error">
              {error}
            </span>
          ) : null}
          <ul className="nx-bn-repeat-notes">
            <li>{t("noteAccept", { name: welperName })}</li>
            <li>{t("noteCharge")}</li>
            <li>{t("noteStop")}</li>
            {promoActive ? <li>{t("notePromo")}</li> : null}
          </ul>
        </>
      ) : null}
    </div>
  );
}
