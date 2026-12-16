import { Badge } from "@welpco/ui";
import { CalendarDays, UserRound } from "lucide-react";
import { notFound } from "next/navigation";
import { AdminDateTime } from "@/components/admin-date-time";
import { RecordBack, RecordError, Connection } from "@/components/record-detail";
import { RelatedLink } from "@/components/queue-navigation";
import styles from "@/components/detail.module.css";
import { ApiClientError } from "@/lib/api/client";
import { formatAdminMoneyCents, formatAdminMoneyMajor, formatScheduledDay, formatRecordStatus as label, shortId } from "@/lib/admin-format";
import { buildBookingAnswerRows } from "@/lib/booking-answers-utils";
import { getAdminJob } from "@/lib/services/admin-job-service";
import { listQuestions } from "@/lib/services/admin-questions-service";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: "Job #" + (await params).id.slice(0, 8) };
}

export default async function AdminJobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [result, questions] = await Promise.allSettled([getAdminJob(id), listQuestions()]);
  if (result.status === "rejected") {
    if (result.reason instanceof ApiClientError && result.reason.statusCode === 404) notFound();
    return <RecordError list="Jobs" error={result.reason} />;
  }
  const job = result.value;
  const answers = buildBookingAnswerRows(job.answers ?? {}, questions.status === "fulfilled" ? questions.value : []);
  return (
    <div className={styles.page}>
      <RecordBack list="Jobs" />
      <section className={styles.panel}>
        <div className={styles.heading}>
          <div><span className={styles.eyebrow}>Job #{id.slice(0, 8)} · {job.subcategoryLabel || job.categoryLabel || shortId(job.categoryId)}</span>
            <h1>{job.title}</h1></div>
          <Badge highContrast size="2" color={job.bookingId ? "green" : "gray"}>{label(job.status)}</Badge>
        </div>
        <div className={styles.facts}>
          <div><small>Scheduled</small><strong>{formatScheduledDay(job.scheduledDate)}</strong>
            <small>{job.scheduledStartTime}–{job.scheduledEndTime} · {job.durationMinutes} min</small></div>
          <div><small>Location</small><strong>{[job.locationCity, job.locationRegion].filter(Boolean).join(", ") || "—"}</strong></div>
          <div><small>Budget</small><strong>{job.budgetCents == null ? "Not set" : formatAdminMoneyCents(job.budgetCents, "CAD") + (job.budgetUnit === "hourly" ? "/hr" : "")}</strong></div>
          <div><small>Applications</small><strong>{job.applicationCount}</strong></div>
        </div>
        <div className={styles.people}>
          <Connection icon={UserRound} caption="Customer" title={job.customerDisplayName || shortId(job.customerId)} href={"/users/" + job.customerId} />
          {job.bookingId ? <Connection icon={CalendarDays} caption="Linked booking" title={"Booking #" + job.bookingId.slice(0, 8)} href={"/bookings/" + job.bookingId} />
            : <p>No linked booking.</p>}
        </div>
      </section>
      <div className={styles.split}>
        <section className={styles.panel}><h2>Applications · {job.applications.length}</h2>
          {!job.applications.length && <p>No applications yet.</p>}
          {job.applications.map((app) => <div className={styles.application} key={app.id}>
            <RelatedLink href={"/users/" + app.welperId} className={styles.row}>
              <span><strong>{app.welperDisplayName || shortId(app.welperId)}</strong>
                <small>{shortId(app.welperId)}{app.welperVerified && " · Verified"}</small></span>
              <span>{label(app.status)}<small>{app.hourlyRateSnapshot != null && formatAdminMoneyMajor(Number(app.hourlyRateSnapshot)) + "/hr"}</small></span>
            </RelatedLink>
            <p>{app.proposalMessage}</p>
            <small>Applied <AdminDateTime value={app.createdAt} /> · Offering {shortId(app.offeringId)}</small>
          </div>)}
        </section>
        <section className={styles.panel}><h2>Job details</h2>
          <p>{job.description}</p>
          <p>{job.locationAddress || "No street address recorded"}</p>
          <div className={styles.reference}>Published · <AdminDateTime value={job.publishedAt} /></div>
          <div className={styles.reference}>Expiry · <AdminDateTime value={job.expiresAt} /></div>
          <div className={styles.reference}>Job ID · {id}</div>
          {answers.map((answer) => <div className={styles.reference} key={answer.key}>
            <strong>{answer.label}</strong><p>{answer.displayValue}</p>
          </div>)}
        </section>
      </div>
    </div>
  );
}
