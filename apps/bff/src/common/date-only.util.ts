const DATE_ONLY_PREFIX = /^(\d{4})-(\d{2})-(\d{2})/;

/**
 * The calendar day a client meant, as UTC midnight, for Postgres `date`
 * columns declared with `utc: true`.
 *
 * `new Date("2026-03-15")` is already UTC midnight, but TypeORM writes `date`
 * columns from local-time parts unless the column is `utc`, so on a server
 * west of UTC it stored the 14th. A full ISO timestamp keeps the calendar day
 * it was written with ("2026-03-15T23:30:00-05:00" → 2026-03-15) rather than
 * the UTC day.
 *
 * Returns null for values that aren't a valid date.
 */
export function toUtcDateOnly(value: string): Date | null {
  const match = DATE_ONLY_PREFIX.exec(value.trim());
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  // Rejects 2026-02-30 and the like, which Date.UTC would roll over.
  if (date.getUTCFullYear() !== Number(y) || date.getUTCMonth() !== Number(m) - 1 || date.getUTCDate() !== Number(d)) {
    return null;
  }
  return date;
}
