import { formatClockRange, formatDay } from "@/components/next/lib/clock";
import type {
  JobApplicationStatus,
  JobPostingStatus,
} from "@/lib/services/job-posting.service";
import { cadLocale } from "@welpco/domain";
import type { Tone } from "@/components/next/ui";

/** Date-only values are pinned to midday so the local day never shifts. */
function parseDate(value: string): Date {
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
}

export function formatJobDate(
  value: string | null | undefined,
  locale: string,
): string | undefined {
  if (!value) return undefined;
  const date = parseDate(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatDay(date, locale);
}

export function formatShortDate(
  value: string | null | undefined,
  locale: string,
): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return formatDay(date, locale, { weekday: false });
}

export function formatTimeRange(
  start: string | null | undefined,
  end: string | null | undefined,
  locale: string,
): string | undefined {
  return formatClockRange(start ?? end, start ? end : null, locale) ?? undefined;
}

export function formatLocation(
  city?: string | null,
  region?: string | null,
): string | undefined {
  if (city && region) return `${city}, ${region}`;
  return city ?? region ?? undefined;
}

/**
 * Three plain groups instead of one wording per backend status:
 * open (published, applications_open), booked (converted_to_booking,
 * completed) and closed (expired, cancelled).
 */
export const JOB_GROUPS = ["open", "booked", "closed"] as const;
export type JobGroup = (typeof JOB_GROUPS)[number];

export function jobGroup(status: JobPostingStatus): JobGroup {
  switch (status) {
    case "published":
    case "applications_open":
      return "open";
    case "converted_to_booking":
    case "completed":
      return "booked";
    default:
      return "closed";
  }
}

const JOB_GROUP_TONE: Record<JobGroup, Tone> = {
  open: "green",
  booked: "amber",
  closed: "gray",
};

export function jobStatusTone(status: JobPostingStatus): Tone {
  return status === "completed" ? "gray" : JOB_GROUP_TONE[jobGroup(status)];
}

/**
 * Message key (under `next.marketplace.status`) for the badge on the job
 * page. "Completed" keeps its own word there; lists only use the groups.
 */
export function jobStatusKey(status: JobPostingStatus): JobGroup | "completed" {
  return status === "completed" ? "completed" : jobGroup(status);
}

/** Why a closed post is closed, as a key under `next.marketplace.closedReason`. */
export function jobClosedReasonKey(status: JobPostingStatus): "expired" | "cancelled" | null {
  if (status === "expired") return "expired";
  if (status === "cancelled") return "cancelled";
  return null;
}

export function applicationStatusTone(status: JobApplicationStatus): Tone {
  switch (status) {
    case "pending":
      return "amber";
    case "accepted":
      return "green";
    case "rejected":
      return "red";
    default:
      return "gray";
  }
}

/** "$25/h" or "$80 total", or nothing when the customer gave no budget. */
export function formatBudget(
  job: { budgetCents?: number | null; budgetUnit?: "hourly" | "total" | null },
  locale: string,
  t: (key: "list.budgetHourly" | "list.budgetTotal", values: { amount: string }) => string,
): string | null {
  if (job.budgetCents == null || job.budgetCents <= 0) return null;
  const amount = new Intl.NumberFormat(cadLocale(locale), {
    style: "currency",
    currency: "CAD",
    minimumFractionDigits: job.budgetCents % 100 === 0 ? 0 : 2,
  }).format(job.budgetCents / 100);
  return t(job.budgetUnit === "total" ? "list.budgetTotal" : "list.budgetHourly", { amount });
}
