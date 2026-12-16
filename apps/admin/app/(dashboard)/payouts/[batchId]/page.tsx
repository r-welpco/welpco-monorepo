import { Badge } from "@welpco/ui";
import { LoadFailure } from "@/components/collection";
import Link from "next/link";
import { notFound } from "next/navigation";
import { QueueBackLink, RelatedLink } from "@/components/queue-navigation";
import { AdminDateTime } from "@/components/admin-date-time";
import { AdminErrorCallout } from "@/components/admin-callout";
import { ApiClientError } from "@/lib/api/client";
import { formatAdminStatusLabel, shortId } from "@/lib/admin-format";
import { getPayoutBatch } from "@/lib/services/admin-payouts-service";
import { formatPayoutDate, payoutDateOptions } from "@/lib/payout-dates";
import ui from "@/components/detail.module.css";
import styles from "../payouts.module.css";
import { PayoutDecision } from "../payout-batch-actions";
import { PayoutChangeDateAction } from "../payout-date-controls";
import { money, PayoutRecipients } from "../payout-welpers-table";
import { PayoutBatchExportClient } from "./payout-batch-export-client";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ batchId: string }> }) {
  return { title: "Payout batch #" + (await params).batchId.slice(0, 8) };
}

export default async function PayoutBatchPage({ params }: { params: Promise<{ batchId: string }> }) {
  const { batchId } = await params;
  let batch;
  try {
    batch = await getPayoutBatch(batchId);
  } catch (e) {
    if (e instanceof ApiClientError && e.statusCode === 404) notFound();
    return <section className={ui.page}>
      <QueueBackLink href="/payouts">← Back to payouts</QueueBackLink>
      <h1>Payout batch</h1>
      {e instanceof ApiClientError && (e.statusCode === 401 || e.statusCode === 403) ?
        <LoadFailure label="this payout batch" retry="" error={e} /> : <>
      <AdminErrorCallout message="Batch unavailable. Check its status before sending funds." />
      <a href={`/payouts/${batchId}`}>Retry</a></>}
    </section>;
  }
  const dates = payoutDateOptions();
  const review = batch.status === "review";
  const leftOut = batch.executionSummary?.leftOut ?? [];
  const blocked = batch.welpers.filter(w => !w.connectReady);
  const ready = batch.welpers.filter(w => w.connectReady);
  const transfers = batch.executionSummary?.transfers ?? [];
  const attached = new Set(batch.welpers.map(w => w.welperId));
  const previous = transfers.filter(t => !attached.has(t.welperId));
  const warning = ["partial", "failed", "executing"].includes(batch.status) || transfers.some(t => t.note || t.error);
  return <div className={`${ui.page} ${styles.stack}`}>
    <div className={ui.back}>
      <QueueBackLink href="/payouts">← Back to payouts</QueueBackLink>
      <Link href={`/audit-logs?batchId=${batch.id}`}>Batch audit log</Link>
      <a href={`/payouts/${batch.id}`}>Refresh status</a>
    </div>
    <section className={`${ui.panel} ${styles.stack}`}>
      <div className={styles.head}>
        <div>
          <span className={ui.eyebrow}>Payout batch · {shortId(batch.id)}</span>
          <h1>{formatPayoutDate(batch.payoutDate)}</h1>
          <small>Toronto · {batch.bookingCount} bookings · {batch.welperCount} welpers</small>
        </div>
        <Badge highContrast color={warning ? "amber" : "green"}>{review ? "Needs approval" : formatAdminStatusLabel(batch.status)}</Badge>
        <PayoutBatchExportClient batchId={batch.id} />
      </div>
      <div className={styles.amounts}>
        {review ? <>
          <div><small>Ready to send · {ready.length}</small><strong>{money(batch.readyCents)}</strong></div>
          <div data-warning={!!blocked.length}><small>Excluded · {blocked.length}</small><strong>{money(batch.blockedCents)}</strong></div>
        </> : <>
          <div><small>Transferred · {transfers.filter(t => t.transferId && !t.error && !t.note).length}</small><strong>{money(batch.transferredCents)}</strong></div>
          <div data-warning={!!leftOut.length}><small>Excluded at approval</small><strong>{leftOut.length}</strong></div>
        </>}
        <div><small>Batch net</small><strong>{money(batch.totalWelperNetCents)}</strong></div>
      </div>
      <details className={styles.details}>
        <summary>Captured payments, fees and platform net</summary>
        <div className={styles.item}>
          <span>Captured {money(batch.totalCustomerCapturedCents)}</span>
          <span>Platform gross {money(batch.totalPlatformGrossCents)}</span>
          <span>Stripe fees {money(batch.totalStripeFeeCents)}</span>
          <span>Platform net {money(batch.totalPlatformNetCents)}</span>
        </div>
      </details>
      {batch.approvedAt && <small>Approved <AdminDateTime value={batch.approvedAt} />
        {batch.approvedBy && <> by <RelatedLink href={`/users/${batch.approvedBy}`}>{shortId(batch.approvedBy)}</RelatedLink></>}
        {batch.executedAt && <> · Run ended <AdminDateTime value={batch.executedAt} /></>}
      </small>}
      {warning && <div className={ui.notice} data-warning="true" role="status">
        {batch.status === "executing" ? "Transfers are still pending. Refresh status to check progress." : "Check individual results in Stripe."}
        {" "}Never resend a payment with a transfer ID.
      </div>}
      {(review || (batch.status === "executing" && batch.resumable)) && <div className={styles.decision}>
        {review && <span>{blocked.length ? "Blocked payments stay pending for a later batch." : "Stripe readiness checked."}</span>}
        <PayoutDecision key={batch.reviewKey + batch.resumable} batch={batch} initialToday={dates.today} />
      </div>}
      {review && !batch.approvedAt && !batch.executedAt && !batch.executionSummary && <details className={styles.details}>
        <summary>Change payout date</summary>
        <PayoutChangeDateAction key={batch.payoutDate} batchId={batch.id} payoutDate={batch.payoutDate} upcomingMonday={dates.upcomingMonday} />
      </details>}
    </section>
    {review && !!blocked.length && <section className={ui.panel}>
      <h2>Blocked · {blocked.length}</h2>
      <PayoutRecipients batch={batch} welpers={blocked} />
    </section>}
    {!!leftOut.length && <section className={ui.panel}>
      <h2>Left pending at approval</h2>
      {leftOut.map(t => <div key={t.welperId} className={styles.row}>
        <RelatedLink href={`/users/${t.welperId}`}>Welper {shortId(t.welperId)}</RelatedLink>
        <span>{formatAdminStatusLabel(t.reason)}</span><strong>{money(t.amountCents)}</strong>
      </div>)}
    </section>}
    <section className={ui.panel}>
      <h2>{review ? "Ready to transfer" : "Transfer results"}</h2>
      <PayoutRecipients batch={batch} welpers={review ? ready : batch.welpers} />
      {previous.map(t => <div key={t.welperId} className={styles.row}>
        <RelatedLink href={`/users/${t.welperId}`}>Welper {shortId(t.welperId)}</RelatedLink>
        <span>{t.transferId} {formatAdminStatusLabel(t.error ?? t.note ?? "Check Stripe")}</span>
        <strong>{money(t.amountCents)}</strong>
      </div>)}
      {!previous.length && !(review ? ready : batch.welpers).length && <p>No payments here.</p>}
    </section>
  </div>;
}
