import { ResultState } from "@/components/result-state";
import { History } from "lucide-react";
import { ExportCsvButton } from "@/components/export-csv-button";
import { Flex, Text } from "@welpco/ui";
import Form from "next/form";
import { redirect } from "next/navigation";
import { QueueRecordLink, QueueBackLink, QueueRestore } from "@/components/queue-navigation";
import { listHref, pageNumber, readQuery, LoadFailure, Paging, type Query } from "@/components/collection";
import s from "@/components/collection.module.css";
import Link from "next/link";
import { AdminDateTime } from "@/components/admin-date-time";
import { AdminPageHeader } from "@/components/admin-page-header";
import { listAdminAuditLogs } from "@/lib/services/admin-audit-service";

export const metadata = { title: "Audit log" };

export const dynamic = "force-dynamic";

function actionLabel(action: string): string {
  return action
    .replace(/^admin\./, "")
    .split(".")
    .map((part) => part.replace(/_/g, " "))
    .join(" · ");
}

function MetadataValue({ name, value }: { name: string; value: unknown }) {
  if (name === "ticketId" && typeof value === "string") {
    return <QueueRecordLink href={"/support-tickets/" + encodeURIComponent(value)}>#{value.slice(0, 8)}</QueueRecordLink>;
  }
  const text =
    value == null
      ? "—"
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  const href =
    typeof value === "string" && /(user|reviewer|reviewee|welper)Id$/i.test(name)
      ? `/users/${encodeURIComponent(value)}`
      : typeof value === "string" && /bookingId$/i.test(name)
        ? `/bookings/${encodeURIComponent(value)}`
        : typeof value === "string" && /disputeId$/i.test(name)
          ? `/disputes/${encodeURIComponent(value)}`
          : typeof value === "string" && /batchId$/i.test(name)
            ? `/payouts/${encodeURIComponent(value)}`
            : null;

  return href ? <QueueRecordLink href={href}>{text}</QueueRecordLink> : <>{text}</>;
}

function AuditMetadata({ metadata }: { metadata?: Record<string, unknown> | null }) {
  if (!metadata || Object.keys(metadata).length === 0) {
    return <Text size="1" color="gray">—</Text>;
  }
  return (
    <Flex direction="column" gap="1">
      {Object.entries(metadata).map(([name, value]) => (
        <Text key={name} size="2" style={{ wordBreak: "break-word" }}>
          <Text color="gray">{name.replace(/([a-z])([A-Z])/g, "$1 $2")}: </Text>
          <MetadataValue name={name} value={value} />
        </Text>
      ))}
    </Flex>
  );
}

const keys = ["batchId", "disputeId", "ticketId", "bookingId", "photoId", "promoId", "reviewId"] as const;
export default async function AuditLogsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const page = pageNumber(q);
  const record = Object.fromEntries(keys.map(key => [key, readQuery(q, key)] as const).filter(([, value]) => value));
  const filters = { ...record, action: readQuery(q, "action"), actorUserId: readQuery(q, "actorUserId") };
  const filtered = Object.values(filters).some(Boolean);
  const href = (p: number) => listHref("/audit-logs", filters, p);
  let list, error;
  try { list = await listAdminAuditLogs({ ...filters, page, limit: 40 }); }
  catch (e) { error = e; }
  const pages = Math.max(1, list?.totalPages ?? 1);
  if (list && page > pages) redirect(href(pages));

  return <div className={s.page}>
    <QueueRestore />
    {Object.keys(record).length > 0 && <nav className={s.actions} aria-label="Audit scope">
      {record.ticketId && <Link href={`/support-tickets/${encodeURIComponent(record.ticketId)}`}>← Return to ticket</Link>}
      {record.disputeId && <Link href={`/disputes/${encodeURIComponent(record.disputeId)}`}>← Return to case</Link>}
      {record.batchId && <Link href={`/payouts/${encodeURIComponent(record.batchId)}`}>← Return to batch</Link>}
      {record.bookingId && <Link href={`/bookings/${encodeURIComponent(record.bookingId)}`}>← Return to booking</Link>}
      {record.photoId && <QueueBackLink href={listHref("/portfolio", { photoId: record.photoId })}>← Portfolio</QueueBackLink>}
      {record.promoId && <QueueBackLink href={listHref("/promo-codes", { promoId: record.promoId })}>← Promo codes</QueueBackLink>}
      {record.reviewId && <Link href="/reviews">← Reviews</Link>}
      <Link href="/audit-logs">Show all entries</Link>
    </nav>}
    <AdminPageHeader title="Audit log" description="Trace decisions by action, account and record. Times are shown in Toronto time."
      actions={!!list?.total && <ExportCsvButton endpoint="/api/admin/audit-logs" filename="welpco-audit-log" params={filters} />} />
    <Form key={href(page)} className={s.filters} action="/audit-logs">
      {Object.entries(record).map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
      <label>Action contains<input className="admin-input" type="search" name="action" placeholder="Try refund, promo or delete" defaultValue={filters.action} /></label>
      <label>Actor account ID<input name="actorUserId" type="search" pattern="[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}" title="Enter the full account ID including hyphens." className="admin-input" placeholder="Full account ID" defaultValue={filters.actorUserId} /></label>
      <div className={s.actions}><button className={s.primary}>Apply filters</button><Link href={listHref("/audit-logs", record)}>Reset</Link></div>
    </Form>
    <div className={s.spread}>
      <nav aria-label="Common actions" className={s.tabs}>
        {Object.entries({ "": "All actions", dispute: "Disputes", support_ticket: "Support", payout: "Payouts", promo: "Promos", portfolio: "Photos", review: "Reviews" }).map(([action, label]) =>
          <Link key={action} aria-current={action === filters.action ? "page" : undefined} href={listHref("/audit-logs", { ...filters, action })}>{label}</Link>)}
      </nav>
      {list && <small role="status">{list.total} entries · Newest first</small>}
    </div>
    {!list ? <LoadFailure error={error} label="audit history" retry={href(page)} /> :
      !list.data.length ? <ResultState icon={<History />} title={filtered ? "No entries match this view" : "No activity recorded yet"}>
        {filtered && <Link href="/audit-logs">View all activity</Link>}
      </ResultState> :
      <section aria-label="Activity" className={s.list}>
        {list.data.map(row => <article key={row.id} className={s.entry}>
          <div className={s.stack}>
            <div className={s.spread}>
              <h3>{actionLabel(row.action)}</h3>
              <small><AdminDateTime value={row.createdAt} timeZone="America/Toronto" /></small>
            </div>
            <div className={s.actions}>
              <small>Recorded by</small>
              <QueueRecordLink href={`/users/${row.actorUserId}`}>{row.actorUserId}</QueueRecordLink>
              <Link href={listHref("/audit-logs", { ...filters, actorUserId: row.actorUserId })}>Filter by actor</Link>
            </div>
            <div className={s.metadata}><AuditMetadata metadata={row.metadata} /></div>
            <div className={s.actions}>
              <small>{row.action}</small>
              {!Object.keys(record).length && keys.filter(key => typeof row.metadata?.[key] === "string").slice(0,1).map(key =>
                <Link key={key} href={listHref("/audit-logs", { [key]: String(row.metadata?.[key]) })}>Related activity →</Link>)}
            </div>
          </div>
        </article>)}
      </section>}
    <Paging page={page} pages={pages} href={href} />
  </div>;
}
