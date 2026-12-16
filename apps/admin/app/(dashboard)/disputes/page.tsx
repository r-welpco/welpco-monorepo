import { ResultState } from "@/components/result-state";
import { QueueRecordLink, QueueRestore } from "@/components/queue-navigation";
import { ExportCsvButton } from "@/components/export-csv-button";
import { DisputeStatusBadge, Button, Flex } from "@welpco/ui";
import { ArrowUpRight, MessagesSquare } from "lucide-react";
import styles from "./disputes.module.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminDateTime } from "@/components/admin-date-time";
import { LoadFailure } from "@/components/collection";
import { AdminPageHeader } from "@/components/admin-page-header";
import { nativeSelectProps } from "@/components/native-form-field";
import { formatAdminMoneyCents, formatAdminStatusLabel, shortId } from "@/lib/admin-format";
import { disputeParties, disputeStates } from "@/lib/dispute-detail-utils";
import { listDisputes } from "@/lib/services/dispute-service";

export const metadata = { title: "Disputes" };

export const dynamic = "force-dynamic";

const LIMIT = 25;

export default async function DisputesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string }>;
}) {
  const sp = await searchParams;
  const pageRaw = parseInt(sp.page ?? "1", 10);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const status = typeof sp.status === "string" && Object.hasOwn(disputeStates, sp.status) ? sp.status : undefined;

  let list;
  let err: unknown;
  try {
    list = await listDisputes(page, LIMIT, status);
  } catch (e) {
    err = e;
    list = { data: [], total: 0, page: 1, limit: LIMIT, totalPages: 1 };
  }

  const buildHref = (p: number, st?: string) => {
    const q = new URLSearchParams();
    if (p > 1) q.set("page", String(p));
    if (st) q.set("status", st);
    const qs = q.toString();
    return qs ? `/disputes?${qs}` : "/disputes";
  };

  // Resolving the last matching case can remove the entire last page.
  if (!err && page > Math.max(1, list.totalPages)) redirect(buildHref(Math.max(1, list.totalPages), status));

  return (
    <Flex direction="column" gap="4">
      <QueueRestore />
      <AdminPageHeader title="Disputes"
        description={status === "open" ? "Open cases · Oldest filed first" : undefined}
        actions={!!list.total && <ExportCsvButton endpoint="/api/disputes" params={{ status }} filename="welpco-disputes" />}
      />
      <div className={styles.list}>
        <form method="get" className={styles.filters}>
          <select name="status" aria-label="Status" defaultValue={status ?? ""} {...nativeSelectProps()}>
            <option value="">All statuses</option>
            {Object.entries(disputeStates).map(([s, state]) => (
              <option key={s} value={s}>{state.label}</option>
            ))}
          </select>
          <Button type="submit">Apply</Button>
          {status && <Link href="/disputes">Clear</Link>}
          {!err && <span>{list.total} {list.total === 1 ? "case" : "cases"} · Page {list.page} of {Math.max(1, list.totalPages)}</span>}
        </form>
        {err ? <LoadFailure error={err} retry={buildHref(page, status)} label="disputes" /> : list.data.length === 0 ? (
          <ResultState embedded icon={<MessagesSquare />} title={status ? "No disputes with this status." : "No disputes yet."} />
        ) : (
          <ul>
            {list.data.map((d) => {
              const { filer } = disputeParties(d);
              const name = [filer?.firstName, filer?.lastName].filter(Boolean).join(" ") || d.filerType;
              return (
                <li key={d.id} className={styles.row}>
                  <div className={styles.summary}>
                    <div className={styles.tags}>
                      <DisputeStatusBadge status={d.status} />
                      {formatAdminStatusLabel(d.category)}
                      {d.bookingCancelledWithOpenDispute && <strong>Cancelled while disputed</strong>}
                    </div>
                    <h2>{d.subject}</h2>
                    <div className={styles.context}>
                      <QueueRecordLink href={`/users/${d.filerId}`}>Filed by {name}</QueueRecordLink>
                      <QueueRecordLink href={`/bookings/${d.bookingId}`}>
                        Booking {shortId(d.bookingId)}{d.bookingStatus && ` · ${formatAdminStatusLabel(d.bookingStatus)}`}
                      </QueueRecordLink>
                    </div>
                  </div>
                  <div className={styles.updated}>{status === "open" ? "Filed" : "Updated"} <AdminDateTime value={status === "open" ? d.createdAt : d.updatedAt} /></div>
                  <div className={styles.amount}>
                    Captured
                    <strong>{d.capturedPayment
                      ? formatAdminMoneyCents(d.capturedPayment.totalCents, d.capturedPayment.currency)
                      : "—"}</strong>
                  </div>
                  <QueueRecordLink href={`/disputes/${d.id}`}>Open <ArrowUpRight size={16} aria-hidden /></QueueRecordLink>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <Flex gap="3">
        {list.page > 1 ? (
          <Button asChild highContrast variant="soft">
            <Link href={buildHref(list.page - 1, status)}>Previous</Link>
          </Button>
        ) : null}
        {list.page < list.totalPages ? (
          <Button asChild highContrast variant="soft">
            <Link href={buildHref(list.page + 1, status)}>Next</Link>
          </Button>
        ) : null}
      </Flex>
    </Flex>
  );
}
