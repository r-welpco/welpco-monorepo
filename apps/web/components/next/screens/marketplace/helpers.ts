import type {
  JobApplicationStatus,
  JobPostingStatus,
} from "@/lib/services/job-posting.service";
import type { Tone } from "@/components/next/ui";

/** Date-only values are pinned to midday so the local day never shifts. */
function parseDate(value: string): Date {
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
}

export function formatJobDate(
  value: string | null | undefined,
  locale: string,
  withYear = false,
): string | undefined {
  if (!value) return undefined;
  const date = parseDate(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(withYear ? { year: "numeric" as const } : {}),
  });
}

export function formatShortDate(
  value: string | null | undefined,
  locale: string,
): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toLocaleDateString(locale, { month: "long", day: "numeric" });
}

export function formatTimeRange(
  start?: string | null,
  end?: string | null,
): string | undefined {
  if (start && end) return `${start}–${end}`;
  return start ?? end ?? undefined;
}

export function formatLocation(
  city?: string | null,
  region?: string | null,
): string | undefined {
  if (city && region) return `${city}, ${region}`;
  return city ?? region ?? undefined;
}

export function jobStatusTone(status: JobPostingStatus): Tone {
  switch (status) {
    case "published":
    case "applications_open":
      return "green";
    case "cancelled":
      return "red";
    case "converted_to_booking":
      return "amber";
    default:
      return "gray";
  }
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
