import { mondayFirstWeekday, parseDateOnly, toLocalDateIso } from "./date-only";

type Visit = {
  scheduledDate: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  status: string;
};

type Block = {
  date: Date | string;
  endDate?: Date | string;
  startTime?: string;
  endTime?: string;
  available: boolean;
};

function iso(value: Date | string) {
  return (typeof value === "string" ? value : value.toISOString()).slice(0, 10);
}

export function moveDay(day: string, count: number) {
  const date = parseDateOnly(day)!;
  date.setDate(date.getDate() + count);
  return toLocalDateIso(date);
}

export function weekDates(selected: string) {
  const offset = mondayFirstWeekday(selected) ?? 0;
  return Array.from({ length: 7 }, (_, i) => moveDay(selected, i - offset));
}

export function calendarDays<V extends Visit, B extends Block>(
  dates: string[], visits: V[], blocks: B[],
) {
  return dates.map((date) => {
    const jobs = visits.filter((job) => job.scheduledDate === date &&
      ["accepted", "pending", "in_progress"].includes(job.status))
      .sort((a, b) => (a.scheduledStartTime ?? "").localeCompare(b.scheduledStartTime ?? ""));
    const off = blocks.filter((block) => !block.available && iso(block.date) <= date &&
      iso(block.endDate ?? block.date) >= date)
      .sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? ""));
    const conflicts = jobs.some((job) => off.some((block) => overlapsVisit(job, block.startTime, block.endTime)));
    return { date, jobs, off, conflicts };
  });
}

export function overlapsVisit(job: Visit, start?: string, end?: string) {
  return !start || !end || !job.scheduledStartTime || !job.scheduledEndTime ||
    (job.scheduledStartTime.slice(0, 5) < end && job.scheduledEndTime.slice(0, 5) > start);
}

export function spansSeveralDays(block: Block) {
  return !!block.endDate && iso(block.endDate) !== iso(block.date);
}

export function checkTimeOff(day: { jobs: Visit[]; off: Block[] }, all: boolean, start: string, end: string) {
  const invalid = !all && (!start || !end || start >= end);
  const duplicate = day.off.some((block) => all || !block.startTime || !block.endTime ||
    (block.startTime.slice(0, 5) < end && block.endTime.slice(0, 5) > start));
  const overlap = day.jobs.some((job) => all || overlapsVisit(job, start, end));
  return { invalid, duplicate, overlap };
}
