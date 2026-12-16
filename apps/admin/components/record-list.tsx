import { ResultState } from "@/components/result-state";
import { LoadFailure } from "./collection";
import Link from "next/link";
import { ArrowLeft, ArrowRight, SearchX, UserPlus } from "lucide-react";
import type { ReactNode } from "react";
import { AdminPageHeader } from "./admin-page-header";
import { QueueRecordLink, QueueRestore } from "./queue-navigation";
import { ExportCsvButton } from "./export-csv-button";
import { RecordTools } from "./record-tools";
import { listHref, PAGE_SIZE, type ListKind, type ListState } from "@/lib/record-list";
import styles from "./records.module.css";

export function RecordList({ kind, state, total, count, error, invalid, children }: {
  kind: ListKind; state: ListState; total: number; count: number;
  error?: unknown; invalid?: string; children: ReactNode;
}) {
  const { filters, sort, offset } = state;
  const users = kind === "users";
  const href = (start: number) => listHref(kind, filters, sort, start);
  const filtered = Object.keys(filters).length > 0;
  return (
    <div className={styles.page}>
      <QueueRestore />
      <AdminPageHeader title={users ? "Users" : "Bookings"}
        actions={users && !error && <QueueRecordLink className={styles.primary} href="/users/new"><UserPlus size={16} /> Create admin</QueueRecordLink>}
      />
      <div className={styles.panel} data-kind={kind}>
        <RecordTools key={href(offset)} kind={kind} state={state} />
        {error ? <LoadFailure label={kind} error={error} retry={href(offset)} /> : invalid ? (
          <ResultState embedded error title={invalid}>
            {filtered && <Link href={listHref(kind, {}, sort)}>Clear filters</Link>}
          </ResultState>
        ) : <>
          <div className={styles.summary}>
            <span role="status">
              {count > 0 && (offset > 0 || count < total) && <>{offset + 1}–{offset + count} of </>}
              <b>{total.toLocaleString("en-CA")} {total === 1 ? (users ? "user" : "booking") : kind}</b>
            </span>
            {count > 0 && <>
              <span aria-hidden className={styles.column}>Status</span>
              <span aria-hidden className={styles.column}>{users ? "Onboarding" : "Scheduled"}</span>
              <span aria-hidden className={styles.column}>{users ? sort.sortBy === "lastLoginAt" ? "Last sign-in" : "Joined" : "Payment"}</span>
            </>}
            {total > 0 && <div className={styles.export} key={href(0)}>
              <ExportCsvButton endpoint={"/api/admin/" + kind} paging={users ? "offset" : "page"}
                params={{ ...filters, ...sort }} filename={"welpco-" + kind} showScope />
            </div>}
          </div>
          {count ? <ul className={styles.rows}>{children}</ul> : (
            <ResultState embedded icon={<SearchX />} title={offset ? "No more records on this page" : filtered ? "No matching " + kind : "No " + kind + " yet"}>
              {offset ? <Link href={href(0)}>Go to first page</Link> :
                filtered && <Link href={listHref(kind, {}, sort)}>Clear filters</Link>}
            </ResultState>
          )}
          {(offset > 0 || offset + PAGE_SIZE < total) && (
            <nav aria-label="Pagination" className={styles.pagination}>
              {offset > 0 && <Link href={href(Math.max(0, offset - PAGE_SIZE))}><ArrowLeft size={16} /> Previous</Link>}
              {offset + PAGE_SIZE < total && <Link href={href(offset + PAGE_SIZE)}>Next <ArrowRight size={16} /></Link>}
            </nav>
          )}
        </>}
      </div>
    </div>
  );
}

export function PreviewInfo({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className={styles.info}>
      {items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}
    </dl>
  );
}
