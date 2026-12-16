import { BriefcaseBusiness } from "lucide-react";
import { ResultState } from "@/components/result-state";
import styles from "@/components/detail.module.css";
import { QueueRecordLink, QueueRestore } from "@/components/queue-navigation";
import { ExportCsvButton } from "@/components/export-csv-button";
import {
  Badge,
  Flex,
  Separator,
  Text,
} from "@welpco/ui";
import Link from "next/link";
import { AdminDateTime } from "@/components/admin-date-time";
import { LoadFailure } from "@/components/collection";
import { AdminPageHeader } from "@/components/admin-page-header";
import { formatRecordStatus, formatScheduledDay, shortId } from "@/lib/admin-format";
import { searchAdminJobs } from "@/lib/services/admin-job-service";

export const metadata = { title: "Jobs" };

export const dynamic = "force-dynamic";

const LIMIT = 25;

const JOB_STATUSES = [
  "",
  "published",
  "applications_open",
  "converted_to_booking",
  "completed",
  "expired",
  "cancelled",
] as const;

const QUICK_PRESETS: { label: string; query: Record<string, string | undefined> }[] = [
  { label: "Open", query: { status: "applications_open" } },
  { label: "Published", query: { status: "published" } },
  { label: "Converted", query: { status: "converted_to_booking" } },
  { label: "Expired", query: { status: "expired" } },
  { label: "Cancelled", query: { status: "cancelled" } },
];

function statusColor(status: string): "blue" | "green" | "gray" | "red" | "amber" {
  switch (status) {
    case "published":
    case "applications_open":
      return "blue";
    case "converted_to_booking":
    case "completed":
      return "green";
    case "expired":
      return "gray";
    case "cancelled":
      return "red";
    default:
      return "amber";
  }
}

export default async function AdminJobsPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    customerId?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
  }>;
}) {
  const sp = await searchParams;
  const pageRaw = parseInt(sp.page ?? "1", 10);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const customerId = sp.customerId?.trim() || undefined;
  const status =
    sp.status && JOB_STATUSES.includes(sp.status as (typeof JOB_STATUSES)[number]) && sp.status !== ""
      ? sp.status
      : undefined;
  const dateFrom = sp.dateFrom?.trim() || undefined;
  const dateTo = sp.dateTo?.trim() || undefined;

  let list;
  let err: unknown;
  try {
    list = await searchAdminJobs({ page, limit: LIMIT, customerId, status, dateFrom, dateTo });
  } catch (e) {
    err = e;
  }

  const totalPages = list?.totalPages ?? 1;
  const buildHref = (p: number, overrides?: Record<string, string | undefined>) => {
    const merged = {
      customerId,
      status,
      dateFrom,
      dateTo,
      ...overrides,
    };
    const q = new URLSearchParams();
    if (p > 1) q.set("page", String(p));
    if (merged.customerId) q.set("customerId", merged.customerId);
    if (merged.status) q.set("status", merged.status);
    if (merged.dateFrom) q.set("dateFrom", merged.dateFrom);
    if (merged.dateTo) q.set("dateTo", merged.dateTo);
    const qs = q.toString();
    return qs ? `/jobs?${qs}` : "/jobs";
  };

  return (
    <Flex direction="column" gap="5">
      <QueueRestore />
      <AdminPageHeader title="Jobs" description="Marketplace postings, applicants and linked bookings" />

      <section className={styles.panel}>
        <nav className={styles.tabs} aria-label="Job views">
          <Link aria-current={!status ? "page" : undefined} href={buildHref(1, { status: undefined })}>All jobs</Link>
          {QUICK_PRESETS.map((preset) => (
            <Link key={preset.label} aria-current={status === preset.query.status ? "page" : undefined}
              href={buildHref(1, preset.query)}>{preset.label}</Link>
          ))}
        </nav>
        <details className={styles.filters}>
          <summary>More filters</summary>
          <form method="get">
            <label>Customer ID<input name="customerId" defaultValue={customerId ?? ""} /></label>
            <label>Status<select name="status" defaultValue={status ?? ""}>
              {JOB_STATUSES.map((s) => <option key={s || "all"} value={s}>
                {s ? formatRecordStatus(s) : "All statuses"}
              </option>)}
            </select></label>
            <label>Created from<input type="date" name="dateFrom" defaultValue={dateFrom ?? ""} /></label>
            <label>Created to<input type="date" name="dateTo" defaultValue={dateTo ?? ""} /></label>
            <button type="submit" className={styles.primary}>Apply filters</button>
          </form>
        </details>
        {(status || customerId || dateFrom || dateTo) && <p>
          {[status && formatRecordStatus(status), customerId && "Customer #" + customerId.slice(0, 8),
            dateFrom && "From " + dateFrom, dateTo && "To " + dateTo].filter(Boolean).join(" · ")}
          {" · "}<Link href="/jobs">Clear filters</Link>
        </p>}
        {err ? <LoadFailure error={err} retry={buildHref(page)} label="jobs" /> : <div className={styles.heading}>
          <h2>{list?.total ?? 0} {list?.total === 1 ? "job" : "jobs"}</h2>
          {!!list?.total && <div className={styles.export}><ExportCsvButton endpoint="/api/admin/jobs" params={{ customerId, status, dateFrom, dateTo }} filename="welpco-jobs" showScope /></div>}
        </div>}
        {!err && !list?.data.length && <ResultState embedded icon={<BriefcaseBusiness />} title="No jobs match." />}
        {list?.data.map((job) => (
          <div className={styles.posting} key={job.id}>
            <div>
              <QueueRecordLink href={"/jobs/" + job.id}>{job.title}</QueueRecordLink>
              <small>{job.subcategoryLabel ?? job.categoryLabel ?? shortId(job.subcategoryId)} · {shortId(job.id)}</small>
              <small>Published <AdminDateTime value={job.publishedAt} dateOnly /></small>
            </div>
            <div><Badge highContrast color={statusColor(job.status)}>{formatRecordStatus(job.status)}</Badge>
              <small>Applications · {job.applicationCount}</small></div>
            <div>{formatScheduledDay(job.scheduledDate)} · {job.scheduledStartTime}–{job.scheduledEndTime}
              <small>{job.durationMinutes} min · {[job.locationCity, job.locationRegion].filter(Boolean).join(", ") || "—"}</small></div>
            <div>
              {job.customerId && <QueueRecordLink href={"/users/" + job.customerId}>Customer #{job.customerId.slice(0, 8)}</QueueRecordLink>}
              {job.bookingId && <QueueRecordLink href={"/bookings/" + job.bookingId}>Booking #{job.bookingId.slice(0, 8)}</QueueRecordLink>}
            </div>
          </div>
        ))}

        {totalPages > 1 && <><Separator size="4" my="3" />

        <Flex justify="between" align="center" px="3" pb="3">
          <Text size="2" color="gray">
            Page {page} of {totalPages} · {list?.total ?? 0} total
          </Text>
          <Flex gap="2">
            {page > 1 ? (
              <Link className={styles.softLink} href={buildHref(page - 1)}>Previous</Link>
            ) : null}
            {page < totalPages ? (
              <Link className={styles.softLink} href={buildHref(page + 1)}>Next</Link>
            ) : null}
          </Flex>
        </Flex></>}
      </section>
    </Flex>
  );
}
