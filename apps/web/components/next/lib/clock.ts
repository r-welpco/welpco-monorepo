/** A next-intl locale code ("fr") or a date-fns locale. */
type LocaleLike = string | { code?: string };

/** "14:00" (or "14:00:00") as the reader's locale writes a time: "2:00 PM", "14 h 00". */
export function formatClock(value: string, locale: LocaleLike): string {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) return value;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return value;
  const code = typeof locale === "string" ? locale : (locale.code ?? "en");
  return new Intl.DateTimeFormat(code, { hour: "numeric", minute: "2-digit" }).format(
    new Date(2000, 0, 1, hours, minutes),
  );
}

/** One way to write a time range everywhere: "2:00 PM – 3:30 PM". */
export function formatClockRange(
  start: string | null | undefined,
  end: string | null | undefined,
  locale: LocaleLike,
): string | null {
  if (!start) return null;
  return end ? `${formatClock(start, locale)} – ${formatClock(end, locale)}` : formatClock(start, locale);
}

function localeCode(locale: LocaleLike): string {
  return typeof locale === "string" ? locale : (locale.code ?? "en");
}

/**
 * One way to write a day everywhere. Long: "Tuesday, December 8"; short:
 * "Tue, Dec 8". The year only shows when it isn't the current one.
 */
export function formatDay(
  date: Date,
  locale: LocaleLike,
  { short = false, weekday = true }: { short?: boolean; weekday?: boolean } = {},
): string {
  const text = new Intl.DateTimeFormat(localeCode(locale), {
    ...(weekday ? { weekday: short ? ("short" as const) : ("long" as const) } : {}),
    month: short ? "short" : "long",
    day: "numeric",
    ...(date.getFullYear() !== new Date().getFullYear() ? { year: "numeric" as const } : {}),
  }).format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A date-only string ("2026-12-08") as local midnight, or a full timestamp. */
export function parseDay(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Notification text from the API carries raw values ("2026-12-16, 10:00 – 12:00").
 * Rewrites them the way the rest of the screens show dates and times.
 */
export function humanizeDates(text: string, locale: LocaleLike): string {
  return text
    .replace(/\b(\d{2}:\d{2})\s*[–-]\s*(\d{2}:\d{2})\b/g, (whole: string, start: string, end: string) =>
      formatClockRange(start, end, locale) ?? whole,
    )
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => {
      const date = parseDay(iso);
      return date ? formatDay(date, locale, { short: true }) : iso;
    });
}

/** A moment as "Dec 6, 2:14 PM", for short notes such as when a request was seen. */
export function formatMoment(value: string | Date | null | undefined, locale: LocaleLike): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const clock = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return `${formatDay(date, locale, { short: true, weekday: false })}, ${formatClock(clock, locale)}`;
}
