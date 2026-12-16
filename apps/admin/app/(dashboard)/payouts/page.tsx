import { Badge } from "@welpco/ui";
import { LoadFailure } from "@/components/collection";
import { ApiClientError } from "@/lib/api/client";
import { QueueRecordLink, QueueRestore } from "@/components/queue-navigation";
import Link from "next/link";
import { AdminDateTime } from "@/components/admin-date-time";
import { AdminErrorCallout } from "@/components/admin-callout";
import { AdminPageHeader } from "@/components/admin-page-header";
import { formatAdminStatusLabel, shortId } from "@/lib/admin-format";
import {
  getPayoutUpcoming,
  listPayoutTaxFailures,
  listPaymentRecoveries,
  listPayoutBatches,
} from "@/lib/services/admin-payouts-service";
import {
  PayoutBuildAction,
  PayoutFeeRefreshAction,
  PayoutRecoveryRefreshAction,
  PayoutTaxRetryAction,
} from "./payout-batch-actions";
import { PayoutRecipients, money } from "./payout-welpers-table";
import { PayoutDateSelection } from "./payout-date-controls";
import { formatPayoutDate, payoutDateOptions } from "@/lib/payout-dates";

import ui from "@/components/detail.module.css";
import styles from "./payouts.module.css";

export const metadata = { title: "Payouts" };

export const dynamic = "force-dynamic";

export default async function PayoutsPage({ searchParams }: {
  searchParams: Promise<{ payoutDate?: string | string[] }>;
}) {
  const query = await searchParams;
  const selectedDate = typeof query.payoutDate === "string" ? query.payoutDate : undefined;
  const dates = payoutDateOptions();
  const [preview, list, recovery, tax] = await Promise.allSettled([
    getPayoutUpcoming(selectedDate),
    listPayoutBatches({ limit: 12 }),
    listPaymentRecoveries(),
    listPayoutTaxFailures({ limit: 25 }),
  ]);
  for (const result of [preview, list, recovery, tax]) {
    if (result.status === "rejected" && result.reason instanceof ApiClientError && result.reason.statusCode === 401) {
      return <><AdminPageHeader title="Payouts" /><LoadFailure label="payouts" retry="" error={result.reason} /></>;
    }
  }
  const upcoming = preview.status === "fulfilled" ? preview.value : null;
  const batches = list.status === "fulfilled" ? list.value.data : null;
  const recoveries = recovery.status === "fulfilled" ? recovery.value.data : null;
  const failures = tax.status === "fulfilled" ? tax.value.data : null;
  const blocked = upcoming?.welpers.filter(w => !w.connectReady) ?? [];
  const existing = upcoming?.existingBatchId;
  return <div className={`${ui.page} ${styles.stack}`}>
    <QueueRestore />
    <AdminPageHeader title="Payouts" description="Review Monday transfers and resolve payment holds." />
    <nav aria-label="Payout work" className="admin-topics">
      <a href="#batches">Batches {batches && `· ${batches.filter(b => b.status === "review").length} to review`}</a>
      <Link href="/payouts/exceptions">Payment exceptions</Link>
      <a href="#recoveries">Recoveries {recoveries && `· ${recoveries.length}`}</a>
      <a href="#tax-failures">Tax issues {failures && `· ${failures.length}`}</a>
    </nav>
    <section className={`${ui.panel} ${styles.stack}`}>
      {upcoming ? <>
        <div className={styles.head}>
          <div>
            <span className={ui.eyebrow}>Monday preview · Toronto</span>
            <h2>{formatPayoutDate(upcoming.payoutDate)}</h2>
          </div>
          {existing ? <QueueRecordLink href={`/payouts/${existing}`}>Open {upcoming.existingBatchStatus} batch →</QueueRecordLink>
            : upcoming.eligiblePendingCount > 0 && <PayoutBuildAction payoutDate={upcoming.payoutDate} existingBatchId={null} existingBatchStatus={null} />}
        </div>
        <div className={styles.amounts}>
          <div><small>Eligible before Stripe checks</small><strong>{money(upcoming.eligibleWelperNetCents)}</strong></div>
          <div><small>Bookings</small><strong>{upcoming.eligiblePendingCount}</strong></div>
          <div><small>Welpers</small><strong>{upcoming.eligibleWelperCount}</strong></div>
          <div data-warning={!!blocked.length}><small>Setup blocked</small><strong>{blocked.length}</strong></div>
        </div>
        <small>Bookings must clear a 24-hour hold. Building a batch sends no money. Review checks each Stripe destination.</small>
        {upcoming.welpers.length > 0 && <details className={styles.details}>
          <summary>View eligible payments and setup issues</summary>
          <PayoutRecipients welpers={[...blocked, ...upcoming.welpers.filter(w => w.connectReady)]} />
        </details>}
        {existing && upcoming.existingBatchStatus === "review" && <details className={styles.details}>
          <summary>Rebuild from current eligibility</summary>
          <p>Review the updated list again before approving.</p>
          <PayoutBuildAction payoutDate={upcoming.payoutDate} existingBatchId={existing} existingBatchStatus="review" />
        </details>}
      </> : <AdminErrorCallout message="Preview unavailable. Check the Monday date or reload the page." />}
      <details className={styles.details} open={!upcoming}>
        <summary>Choose another Monday</summary>
        <PayoutDateSelection key={upcoming?.payoutDate} payoutDate={upcoming?.payoutDate ?? dates.upcomingMonday}
          upcomingMonday={dates.upcomingMonday} recentMonday={dates.recentMonday} />
      </details>
    </section>
    <section className={ui.panel} id="batches" tabIndex={-1}>
      <h2>Recent batches</h2>
      {!batches ? <AdminErrorCallout message="Recent batches unavailable." /> : !batches.length ? <p>No batches yet.</p> :
        batches.map(b => <div key={b.id} className={styles.row}>
          <div className={styles.person}>
            <strong>{formatPayoutDate(b.payoutDate)}</strong>
            <small>{b.bookingCount} bookings · {b.welperCount} welpers</small>
          </div>
          <Badge highContrast color={["failed", "partial"].includes(b.status) ? "amber" : "green"}>
            {b.status === "review" ? "Needs approval" : formatAdminStatusLabel(b.status)}
          </Badge>
          <strong>{money(b.totalWelperNetCents)}</strong>
          <QueueRecordLink href={`/payouts/${b.id}`}>{b.status === "review" ? "Review" : "Open"} {shortId(b.id)}</QueueRecordLink>
        </div>)}
    </section>
    <section className={ui.panel} id="recoveries" tabIndex={-1}>
      <h2>Transfer recoveries</h2>
      {!recoveries ? <AdminErrorCallout message="Recoveries unavailable." /> : !recoveries.length ? <p>No outstanding recoveries.</p> :
        recoveries.map(task => <article key={task.id} className={styles.row}>
          <div className={styles.person}>
            <Link href={`/bookings/${task.bookingId}`}>Booking {shortId(task.bookingId)}</Link>
            <small>{formatAdminStatusLabel(task.status)} · {money(task.recoveredCents)} of {money(task.requiredReversalCents)} recovered</small>
            <small>Opened <AdminDateTime value={task.createdAt} /></small>
            {task.exceptionMessage && <p>{task.exceptionMessage}</p>}
          </div>
          <strong>{money(task.outstandingCents)} outstanding</strong>
          <a href={task.stripeDashboardUrl} target="_blank" rel="noopener noreferrer">{task.stripeTransferId} ↗</a>
          <PayoutRecoveryRefreshAction stripeTransferId={task.stripeTransferId} />
        </article>)}
    </section>
    <section className={ui.panel} id="tax-failures" tabIndex={-1}>
      <div className={styles.head}><h2>Stripe tax issues</h2><PayoutTaxRetryAction /></div>
      {!failures ? <AdminErrorCallout message="Tax issues unavailable." /> : !failures.length ? <p>No tax issues.</p> :
        failures.map(f => <article key={f.kind + f.id} className={styles.row}>
          <div className={styles.person}>
            <Link href={`/bookings/${f.bookingId}`}>Booking {shortId(f.bookingId)}</Link>
            <small>{f.kind === "transaction" ? "Tax transaction" : "Refund reversal"} · {formatAdminStatusLabel(f.status ?? "unknown")}</small>
            <small>{f.stripeTaxReversalId ?? f.stripeTaxTransactionId ?? f.stripeTaxCalculationId ?? f.refundId}</small>
          </div>
          <strong>{f.error ?? "No error details"}</strong>
          <AdminDateTime value={f.updatedAt} />
        </article>)}
    </section>
    <div className={ui.back}><PayoutFeeRefreshAction /><Link href="/payouts/exceptions">Review failed payments and fee holds →</Link></div>
  </div>;
}
