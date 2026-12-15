"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cadLocale, formatCadFromCents, parseDateOnly } from "@welpco/domain";

import { Section, Stat } from "@/components/next/ui";
import type { WelperEarningItem } from "@/lib/services/payout-service";

const WEEKS = 8;
const DAY_MS = 24 * 60 * 60 * 1000;

function mondayOf(date: Date): Date {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
}

/**
 * What the Welper earned per week, by job date, over the last eight weeks.
 * Shown only when every job in that window is loaded, so a bar is never short.
 */
export function EarningsWeeks({
  items,
  complete,
}: {
  items: WelperEarningItem[];
  /** True when there are no further pages to load. */
  complete: boolean;
}) {
  const t = useTranslations("next.earnings.weeks");
  const locale = useLocale();

  const data = useMemo(() => {
    const thisWeek = mondayOf(new Date());
    const first = new Date(thisWeek.getTime());
    first.setDate(first.getDate() - (WEEKS - 1) * 7);
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    const weeks = Array.from({ length: WEEKS }, (_, index) => {
      const start = new Date(first.getTime());
      start.setDate(start.getDate() + index * 7);
      return { start, cents: 0 };
    });
    let monthCents = 0;
    let oldest: Date | null = null;
    let any = false;
    for (const item of items) {
      if (item.status === "on_hold" || !item.scheduledDate) continue;
      const date = parseDateOnly(item.scheduledDate);
      if (!date) continue;
      if (!oldest || date < oldest) oldest = date;
      // By job date, like the weeks: a job checked out just before midnight is dated tomorrow.
      if (date >= startOfMonth && date < startOfNextMonth) monthCents += item.netCents;
      const index = Math.floor((mondayOf(date).getTime() - first.getTime()) / (7 * DAY_MS) + 0.5);
      if (index >= 0 && index < WEEKS) {
        weeks[index].cents += item.netCents;
        any = true;
      }
    }
    const covered = complete || (oldest !== null && oldest < first && oldest < startOfMonth);
    return { weeks, monthCents, any, covered };
  }, [items, complete]);

  if (!data.covered || !data.any) return null;

  const money = (cents: number) => formatCadFromCents(cents, locale);
  const short = new Intl.DateTimeFormat(cadLocale(locale), { month: "short", day: "numeric" });
  const max = Math.max(...data.weeks.map((week) => week.cents), 1);
  const current = data.weeks[WEEKS - 1];
  const previous = data.weeks[WEEKS - 2];

  return (
    <Section title={t("title")}>
      <div className="nx-earnings-stats">
        <Stat
          label={t("thisWeek")}
          value={money(current.cents)}
          hint={t("lastWeek", { amount: money(previous.cents) })}
        />
        <Stat label={t("thisMonth")} value={money(data.monthCents)} />
      </div>
      <ol className="nx-earnings-chart" aria-label={t("chartLabel")}>
        {data.weeks.map((week, index) => (
          <li key={week.start.getTime()} data-current={index === WEEKS - 1 || undefined}>
            <span className="nx-earnings-bar-value">{week.cents > 0 ? money(week.cents) : ""}</span>
            <span
              className="nx-earnings-bar"
              style={{ height: `${Math.max(2, Math.round((week.cents / max) * 96))}px` }}
              aria-hidden="true"
            />
            <span className="nx-earnings-bar-label">
              <span className="nx-sr">{t("weekOf")} </span>
              {short.format(week.start)}
            </span>
          </li>
        ))}
      </ol>
      <p className="nx-small" style={{ margin: 0 }}>
        {t("note")}
      </p>
    </Section>
  );
}
