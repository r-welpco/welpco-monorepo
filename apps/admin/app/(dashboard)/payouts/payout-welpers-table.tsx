import { Badge } from "@welpco/ui";
import { RelatedLink } from "@/components/queue-navigation";
import { AdminDateTime } from "@/components/admin-date-time";
import { formatAdminMoneyCents, formatAdminStatusLabel, shortId } from "@/lib/admin-format";
import type { PayoutBatchReview, PayoutWelperRollup } from "@/lib/services/admin-payouts-service";
import { PayoutLineDetailsButton, PayoutWelperDetailsButton } from "./payout-computation-details-modal";
import styles from "./payouts.module.css";

export function money(cents: number) {
  return formatAdminMoneyCents(cents, "CAD");
}

export function PayoutRecipients({ welpers, batch }: { welpers: PayoutWelperRollup[]; batch?: PayoutBatchReview }) {
  const review = batch?.status === "review";
  const outcomes = new Map(batch?.executionSummary?.transfers?.map(t => [t.welperId, t]));
  return welpers.map(w => {
    const transfer = outcomes.get(w.welperId);
    const destination = batch?.executionSummary?.destinations?.[w.welperId];
    const issue = transfer?.error || transfer?.note;
    const failed = w.lines.some(l => l.status === "failed") || transfer?.error;
    const transferred = transfer?.transferId || (w.lines.length > 0 && w.lines.every(l => l.stripeTransferId));
    const label = w.welperEmail ?? w.welperName ?? shortId(w.welperId);
    const status = !batch || review
      ? !w.connectReady ? "Blocked" : review ? "Ready" : "Setup on file"
      : issue && transferred ? "Verify in Stripe" : failed ? "Failed" : transferred ? "Transferred" : "Pending";
    return <article className={styles.row} key={w.welperId}>
      <div className={styles.person}>
        <RelatedLink href={`/users/${w.welperId}`}>{label}</RelatedLink>
        {review || !batch ? <small>{w.blockedReason || (w.connectReady
          ? (review ? "Stripe payouts enabled" : "Live check at review") : "Stripe setup incomplete")}
          {w.stripeConnectAccountId && ` · ${w.stripeConnectAccountId}`}</small> :
          <small>{transfer?.transferId ?? "See booking status below"}{destination && ` · ${destination}`}</small>}
        {issue && <small>{formatAdminStatusLabel(issue)}</small>}
      </div>
      <Badge highContrast color={!!issue || !!failed || status === "Blocked" ? "amber" : "green"}>{status}</Badge>
      <strong>{money(w.welperNetCents)}</strong>
      <PayoutWelperDetailsButton welper={w} />
      <details className={styles.details}>
        <summary>{w.bookingCount} {w.bookingCount === 1 ? "booking" : "bookings"} · View payments</summary>
        {w.lines.map(line => <div className={styles.item} key={line.ledgerId}>
          <div>
            <RelatedLink href={`/bookings/${line.bookingId}`}>Booking {shortId(line.bookingId)}</RelatedLink>
            <small>Released <AdminDateTime value={line.paymentReleasedAt} /></small>
            <small>{formatAdminStatusLabel(line.status)} · {line.stripeTransferId ?? line.exclusionReason ?? "No transfer ID"}</small>
          </div>
          <div><strong>{money(line.welperNetCents)}</strong><small>Captured {money(line.customerTotalCents)}</small></div>
          <PayoutLineDetailsButton line={line} welperLabel={label} />
        </div>)}
      </details>
    </article>;
  });
}
