import { BriefcaseBusiness, MessageSquareWarning, UserRound, HardHat, CalendarDays } from "lucide-react";
import { RelatedLink } from "@/components/queue-navigation";
import { RecordBack, RecordError, Connection } from "@/components/record-detail";
import styles from "@/components/detail.module.css";
import { ApiClientError } from "@/lib/api/client";
import {
  Badge,
  Card,
  Flex,
  Text,
} from "@welpco/ui";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminDateTime } from "@/components/admin-date-time";
import { AdminTimeline } from "@/components/admin-timeline";
import { DetailRow, DetailTable } from "@/components/detail-rows";
import {
  formatAdminAddress,
  formatAdminMoneyCents,
  formatAdminMoneyMajor,
  formatAdminStatusLabel,
  formatRecordStatus,
} from "@/lib/admin-format";
import { buildBookingAnswerRows } from "@/lib/booking-answers-utils";
import { buildBookingTimeline, formatScheduleWindow, paymentIssue } from "@/lib/booking-detail-utils";
import { listQuestions } from "@/lib/services/admin-questions-service";
import { getAdminBooking, getBookingLinks } from "@/lib/services/admin-booking-service";
import { BookingActions, PaymentRefreshAction } from "./booking-actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: "Booking #" + (await params).id.slice(0, 8) };
}

export default async function AdminBookingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [result, linked, questions] = await Promise.allSettled([
    getAdminBooking(id), getBookingLinks(id), listQuestions(),
  ]);
  if (result.status === "rejected") {
    if (result.reason instanceof ApiClientError && result.reason.statusCode === 404) notFound();
    return <RecordError list="Bookings" error={result.reason} />;
  }
  const booking = result.value;
  const links = linked.status === "fulfilled" ? linked.value : undefined;
  const timelineEvents = buildBookingTimeline(booking, links);
  const answerRows = buildBookingAnswerRows(booking.answers ?? {}, questions.status === "fulfilled" ? questions.value : []);
  const receipt = booking.serviceReceipt ?? null;
  const receiptCurrency = receipt?.currency ?? "CAD";

  const issue = paymentIssue(booking);
  const activeCase = links?.disputes.find((d) => !["closed", "resolved", "withdrawn"].includes(d.status));
  const phase = booking.paymentPhase;
  const authorization = booking.paymentAuthorizationStatus;
  const service = booking.offeringLabel || "Service booking";
  const refund = booking.refundSummary;
  const refundLabel = refund && (refund.netPaidCents === 0 ? "Refunded" : "Partially refunded");
  const payment = phase || authorization;
  return (
    <div className={styles.page}>
      <RecordBack list="Bookings" support={"/support-tickets?bookingId=" + booking.id} />
      <section className={styles.panel}>
        <div className={styles.heading}>
          <div><span className={styles.eyebrow}>Booking #{id.slice(0, 8)}</span>
            <h1>{service}</h1></div>
          <Badge highContrast size="2" color={booking.status === "disputed" ? "amber" : "gray"}>{booking.cancellationSource === "request_expired" ? "Expired" : formatRecordStatus(booking.status)}</Badge>
        </div>
        <div className={styles.facts}>
          <div><small><CalendarDays size={15} /> Scheduled</small><strong>{formatScheduleWindow(booking)}</strong>
            {booking.timezoneName && <small>{booking.timezoneName}</small>}</div>
          <div><small>{receipt ? "Receipt total" : "Quoted total"}</small><strong>
            {receipt ? formatAdminMoneyCents(receipt.totalCents, receiptCurrency) : formatAdminMoneyMajor(booking.totalPrice, receiptCurrency)}
          </strong></div>
          <div><small>Payment</small><strong style={issue ? { color: "var(--red-11)" } : undefined}>{refundLabel ?? (payment ? formatRecordStatus(payment) : "Not recorded")}</strong>
            {refund ? <small>Net paid · {formatAdminMoneyCents(refund.netPaidCents, refund.currency)}</small> : authorization && phase && authorization !== phase && <small>Authorization · {formatRecordStatus(authorization)}</small>}</div>
        </div>
        <div className={styles.people}>
          {booking.customerId && <Connection href={"/users/" + booking.customerId} icon={UserRound}
            title={booking.customerFirstName || "#" + booking.customerId.slice(0, 8)} caption="Customer" />}
          {booking.welperId && <Connection href={"/users/" + booking.welperId} icon={HardHat}
            title={booking.welperDisplayName || "#" + booking.welperId.slice(0, 8)} caption="Welper" />}
        </div>
        <div className={styles.notice} data-warning={issue || !!activeCase || !links}>
          <div><strong>{issue ? "Review payment authorization" : activeCase ? "Review the dispute" :
            booking.status === "pending" ? "Awaiting a response from the welper" :
            booking.status === "accepted" ? "Awaiting check-in" : booking.status === "in_progress" ? "Service in progress" : "Review booking activity"}</strong>
            {issue && <p>{booking.paymentAuthorizationFailureMessage || formatAdminStatusLabel(booking.paymentAuthorizationRiskCode || authorization || "Check the payment details.")}</p>}
            {booking.status === "pending" && booking.requestExpiresAt && <p>Response due · <AdminDateTime value={booking.requestExpiresAt} /></p>}
            {booking.status === "accepted" && booking.paymentAuthorizationDeadlineAt && <p>Auto-cancel cutoff · <AdminDateTime value={booking.paymentAuthorizationDeadlineAt} /></p>}
          </div>
          {issue && <a href="#payment">View payment</a>}
          {activeCase && <RelatedLink href={"/disputes/" + activeCase.id}>Open dispute</RelatedLink>}
          {!issue && !activeCase && <a href="#activity">View timeline</a>}
        </div>
      </section>
      <div className={styles.split}>
        <section className={styles.panel}><h2>Related records</h2>
          {!links ? <p role="alert">Could not load linked records. <a href="">Retry</a></p> :
            <>
              {links.jobs.map((job) => <Connection key={job.id} href={"/jobs/" + job.id} icon={BriefcaseBusiness}
                caption={"Job · " + formatAdminStatusLabel(job.status)} title={job.title} />)}
              {links.disputes.map((d) => <Connection key={d.id} href={"/disputes/" + d.id} icon={MessageSquareWarning}
                caption={"Dispute · " + formatAdminStatusLabel(d.status)} title={d.subject} />)}
              {!links.jobs.length && !links.disputes.length && <p>No linked jobs or disputes.</p>}
            </>}
          <div className={styles.reference}>Booking ID · {booking.id}</div>
        </section>
        <section className={styles.panel} id="activity"><h2>Timeline</h2>
          <AdminTimeline events={timelineEvents} />
        </section>
      </div>
      <div className={styles.split}>
        <div className={styles.more}>
          <Card size="2" title="Schedule & pricing">
            <DetailTable>
              <DetailRow label="Scheduled">{formatScheduleWindow(booking)}</DetailRow>
              {booking.reschedules?.map((move) => (
                <DetailRow key={move.id} label={`Time change · ${formatRecordStatus(move.status)}`}>
                  {move.requestedBy === booking.customerId ? "Customer" : "Welper"} · <AdminDateTime value={move.originalStart} /> → <AdminDateTime value={move.proposedStart} />
                  {move.status === "pending" && <> · Expires <AdminDateTime value={move.expiresAt} /></>}
                </DetailRow>
              ))}
              <DetailRow label="Timezone">{booking.timezoneName ?? "Legacy UTC offset"}</DetailRow>
              <DetailRow label="Duration">
                {booking.durationMinutes != null ? `${booking.durationMinutes} min` : "—"}
              </DetailRow>
              <DetailRow label="Hourly rate">
                {formatAdminMoneyMajor(booking.hourlyRate, receiptCurrency)}
              </DetailRow>
              <DetailRow label="Quoted total">
                {formatAdminMoneyMajor(booking.totalPrice, receiptCurrency)}
              </DetailRow>
              <DetailRow label="Service offering">
                <RelatedLink href={`/users/${booking.welperId}`}>
                  <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                    {booking.serviceOfferingId}
                  </Text>
                </RelatedLink>
              </DetailRow>
            </DetailTable>
          </Card>

          <Card size="2" title="Participants">
            <DetailTable>
              <DetailRow label="Customer">
                <Flex direction="column" gap="1">
                  {booking.customerFirstName ? (
                    <Text size="2">{booking.customerFirstName}</Text>
                  ) : null}
                  <RelatedLink href={`/users/${booking.customerId}`}>
                    <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                      {booking.customerId}
                    </Text>
                  </RelatedLink>
                </Flex>
              </DetailRow>
              <DetailRow label="Welper">
                <RelatedLink href={`/users/${booking.welperId}`}>
                  <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                    {booking.welperId}
                  </Text>
                </RelatedLink>
              </DetailRow>
              <DetailRow label="Created"><AdminDateTime value={booking.createdAt} /></DetailRow>
              <DetailRow label="Last updated"><AdminDateTime value={booking.updatedAt} /></DetailRow>
            </DetailTable>
          </Card>

          <Card size="2" title="Location & notes">
            <DetailTable>
              <DetailRow label="Address">
                <Text size="1" style={{ whiteSpace: "pre-wrap" }}>
                  {formatAdminAddress(booking.address)}
                </Text>
              </DetailRow>
              <DetailRow label="Booking notes">
                <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
                  {booking.notes?.trim() || "—"}
                </Text>
              </DetailRow>
            </DetailTable>
          </Card>

        </div>
        <Card size="2" id="payment" title="Payment">
          <DetailTable>
            {refund && (
              <>
                <DetailRow label="Refund status">{refundLabel}</DetailRow>
                <DetailRow label="Original charge">{formatAdminMoneyCents(refund.capturedCents, refund.currency)}</DetailRow>
                <DetailRow label="Refunded">{formatAdminMoneyCents(refund.refundedCents, refund.currency)}</DetailRow>
                <DetailRow label="Net paid"><strong>{formatAdminMoneyCents(refund.netPaidCents, refund.currency)}</strong></DetailRow>
              </>
            )}
            <DetailRow label={refund ? "Original payment phase" : "Payment phase"}>
              {booking.paymentPhase ? formatRecordStatus(booking.paymentPhase) : "—"}
            </DetailRow>
            <DetailRow label="Capture eligible at">
              <AdminDateTime value={booking.captureEligibleAt} />
            </DetailRow>
            <DetailRow label={refund ? "Original authorization" : "Authorization"}>
              {booking.paymentAuthorizationStatus
                ? formatRecordStatus(booking.paymentAuthorizationStatus)
                : "—"}
            </DetailRow>
            <DetailRow label="Authorization due">
              <AdminDateTime value={booking.paymentAuthorizationDueAt} />
            </DetailRow>
            <DetailRow label="Auto-cancel cutoff">
              <AdminDateTime value={booking.paymentAuthorizationDeadlineAt} />
            </DetailRow>
            <DetailRow label="Stripe authorization expires">
              <AdminDateTime value={booking.paymentAuthorizationExpiresAt} />
            </DetailRow>
            <DetailRow label="Authorization risk">
              {booking.paymentAuthorizationRiskCode
                ? formatAdminStatusLabel(booking.paymentAuthorizationRiskCode)
                : "None"}
            </DetailRow>
            <DetailRow label="Last authorization attempt">
              <AdminDateTime value={booking.paymentAuthorizationLastAttemptAt} />
            </DetailRow>
            <DetailRow label="Authorization attempts">
              {booking.paymentAuthorizationAttemptCount ?? 0}
            </DetailRow>
            {booking.paymentAuthorizationFailureCode ? (
              <DetailRow label="Payment issue code">
                <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                  {booking.paymentAuthorizationFailureCode}
                </Text>
              </DetailRow>
            ) : null}
            <DetailRow label="Card brand">
              {booking.paymentCardBrand ? formatRecordStatus(booking.paymentCardBrand) : "—"}
            </DetailRow>
            <DetailRow label="Stripe payment">
              {booking.stripeDashboardUrl ? (
                <Link href={booking.stripeDashboardUrl} target="_blank" rel="noopener noreferrer">
                  {booking.stripePaymentIntentId ?? "Open in Stripe"}
                </Link>
              ) : "—"}
            </DetailRow>
            <DetailRow label="Stripe charge">
              {booking.stripeChargeId ?? "—"}
            </DetailRow>
            <DetailRow label="Capture reason">
              {booking.paymentCaptureReason
                ? formatAdminStatusLabel(booking.paymentCaptureReason)
                : "—"}
            </DetailRow>
            <DetailRow label="Refresh">
              <PaymentRefreshAction bookingId={booking.id} />
            </DetailRow>
            <DetailRow label="Dispute report deadline">
              <AdminDateTime value={booking.disputeReportDeadlineAt} />
            </DetailRow>
          </DetailTable>
        </Card>
      </div>

      {booking.cancellationReason || booking.declineReason ? (
        <Card size="2" title="Outcome notes">
          <DetailTable>
            {booking.cancellationReason ? (
              <DetailRow label="Cancellation reason">
                <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
                  {booking.cancellationReason}
                </Text>
              </DetailRow>
            ) : null}
            {booking.cancellationReason ? (
              <>
                <DetailRow label="Cancellation source">
                  {booking.cancellationSource
                    ? formatAdminStatusLabel(booking.cancellationSource)
                    : "Legacy / unknown"}
                </DetailRow>
                <DetailRow label="Cancelled by">{booking.cancelledBy ?? "System / unknown"}</DetailRow>
                <DetailRow label="Cancellation fee">
                  {formatAdminMoneyCents(booking.cancellationFeeCents ?? 0, receiptCurrency)}
                </DetailRow>
              </>
            ) : null}
            {booking.declineReason ? (
              <DetailRow label="Decline reason">
                <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
                  {booking.declineReason}
                </Text>
              </DetailRow>
            ) : null}
          </DetailTable>
        </Card>
      ) : null}

      {receipt ? (
        <Card size="2" title="Service receipt">
          <DetailTable>
            <DetailRow label="Receipt ID">
              <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                {receipt.id}
              </Text>
            </DetailRow>
            <DetailRow label="Billing window">
              <AdminDateTime value={receipt.billingCheckInAt} /> –{" "}
              <AdminDateTime value={receipt.billingCheckOutAt} />
            </DetailRow>
            <DetailRow label="Hourly rate">
              {formatAdminMoneyMajor(receipt.hourlyRate, receipt.currency)}
            </DetailRow>
            <DetailRow label="Subtotal">
              {formatAdminMoneyCents(receipt.subtotalCents, receipt.currency)}
            </DetailRow>
            {!!receipt.discountCents && <>
              <DetailRow label="Original subtotal">{formatAdminMoneyCents(receipt.originalSubtotalCents ?? receipt.subtotalCents, receipt.currency)}</DetailRow>
              <DetailRow label="Promo discount funded by Welpco">−{formatAdminMoneyCents(receipt.discountCents, receipt.currency)}{booking.promo ? ` (${booking.promo.code}, ${booking.promo.percentage}%)` : ""}</DetailRow>
            </>}
            <DetailRow label="Tax">
              {formatAdminMoneyCents(receipt.taxCents, receipt.currency)} ({receipt.taxRateBps} bps)
            </DetailRow>
            <DetailRow label="Total charged">
              {formatAdminMoneyCents(receipt.totalCents, receipt.currency)}
            </DetailRow>
            <DetailRow label="Confirmed"><AdminDateTime value={receipt.confirmedAt} /></DetailRow>
            <DetailRow label="Sent to customer">
              <AdminDateTime value={receipt.sentToCustomerAt} />
            </DetailRow>
            <DetailRow label="Stripe Tax transaction">
              {receipt.stripeTaxTransactionStatus
                ? formatAdminStatusLabel(receipt.stripeTaxTransactionStatus)
                : "Not recorded"}
            </DetailRow>
            {receipt.stripeTaxTransactionId ? (
              <DetailRow label="Tax transaction ID">
                <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                  {receipt.stripeTaxTransactionId}
                </Text>
              </DetailRow>
            ) : null}
            {receipt.stripeTaxTransactionError ? (
              <DetailRow label="Tax exception">
                <Text size="2" color="red">
                  {receipt.stripeTaxTransactionError}
                </Text>
              </DetailRow>
            ) : null}
            {receipt.notes ? (
              <DetailRow label="Receipt notes">
                <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
                  {receipt.notes}
                </Text>
              </DetailRow>
            ) : null}
            {receipt.evidenceFiles && receipt.evidenceFiles.length > 0 ? (
              <DetailRow label="Evidence files">
                <Flex direction="column" gap="1">
                  {receipt.evidenceFiles.map((file, i) => (
                    <Text key={file.id ?? file.key ?? i} size="1">
                      {file.signedUrl ? (
                        <Link href={file.signedUrl} target="_blank" rel="noopener noreferrer">
                          {file.key}
                        </Link>
                      ) : (
                        <Text style={{ fontFamily: "ui-monospace, monospace" }}>{file.key}</Text>
                      )}
                    </Text>
                  ))}
                </Flex>
              </DetailRow>
            ) : null}
          </DetailTable>
        </Card>
      ) : null}

      {answerRows.length > 0 ? (
        <Card size="2" title={`Booking answers (${answerRows.length})`}>
          <DetailTable>
            {answerRows.map((row) => (
              <DetailRow key={row.key} label={row.label}>
                <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
                  {row.displayValue}
                </Text>
              </DetailRow>
            ))}
          </DetailTable>
        </Card>
      ) : null}

      <BookingActions bookingId={booking.id} status={booking.status} />

      <details>
        <summary>
          <Text size="2" weight="medium" style={{ cursor: "pointer" }}>
            Raw JSON
          </Text>
        </summary>
        <Card size="2" style={{ marginTop: "var(--space-3)" }}>
          <pre
            style={{
              margin: 0,
              fontSize: "0.75rem",
              overflow: "auto",
              maxHeight: "50vh",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {JSON.stringify(booking, null, 2)}
          </pre>
        </Card>
      </details>
    </div>
  );
}
