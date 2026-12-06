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
