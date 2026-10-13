/** UI dates follow the same Toronto calendar as backend payout scheduling. */
export function payoutToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function payoutDateOptions(now: Date = new Date()) {
  const today = payoutToday(now);
  const anchor = new Date(`${today}T12:00:00Z`);
  const daysSinceMonday = (anchor.getUTCDay() + 6) % 7;
  const monday = new Date(anchor);
  monday.setUTCDate(anchor.getUTCDate() - daysSinceMonday);
  const recentMonday = monday.toISOString().slice(0, 10);
  if (daysSinceMonday !== 0) monday.setUTCDate(monday.getUTCDate() + 7);
  return { today, recentMonday, upcomingMonday: monday.toISOString().slice(0, 10) };
}

export function formatPayoutDate(date: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(`${date}T12:00:00Z`));
}
