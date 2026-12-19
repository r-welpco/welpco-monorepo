import { LoadFailure } from "@/components/collection";
import { QueueBackLink, RelatedLink, RecordTrail } from "@/components/queue-navigation";
import { DisputeStatusBadge, Card, Flex, Grid, Heading, Text } from "@welpco/ui";
import Link from "next/link";
import styles from "../disputes.module.css";
import { ApiClientError } from "@/lib/api/client";
import { notFound } from "next/navigation";
import { AdminDateTime } from "@/components/admin-date-time";
import { AdminInfoCallout, AdminSuccessCallout, AdminWarningCallout } from "@/components/admin-callout";
import { AdminTimeline } from "@/components/admin-timeline";
import { DetailRow, DetailTable } from "@/components/detail-rows";
import { formatAdminMoneyCents, formatAdminStatusLabel } from "@/lib/admin-format";
import { buildDisputeTimeline, disputeParties, disputeStates } from "@/lib/dispute-detail-utils";
import {
  getDisputeById,
  type DisputeEvidenceItem,
  type DisputeItem,
  type DisputeParticipantSummary,
} from "@/lib/services/dispute-service";
import { CaseWorkspace } from "./case-workspace";
import { CaseFooter } from "./case-footer";
import { ResolutionForm } from "./resolution-form";
import { AcceptRefundedAmountAction, RefundReconcileAction } from "./refund-retry-action";

export const dynamic = "force-dynamic";

function participantName(p: DisputeParticipantSummary): string {
  return [p.firstName, p.lastName].filter(Boolean).join(" ") || "—";
}

function ParticipantCard({ title, participant }: { title: string; participant: DisputeParticipantSummary }) {
  return (
    <Card size="2" title={title}>
      <DetailTable>
        <DetailRow label="Name">{participantName(participant)}</DetailRow>
        <DetailRow label="User ID">
          <RelatedLink href={`/users/${participant.userId}`}>
            <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
              {participant.userId}
            </Text>
          </RelatedLink>
        </DetailRow>
        <DetailRow label="Email">
          {participant.email ? (
            <a href={`mailto:${participant.email}`}>{participant.email}</a>
          ) : (
            <Text size="2" color="gray">
              Not on account
            </Text>
          )}
        </DetailRow>
        <DetailRow label="Phone">{participant.phoneDisplay ?? "—"}</DetailRow>
        <DetailRow label="Role">{participant.role}</DetailRow>
      </DetailTable>
    </Card>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: "Case #" + (await params).id.slice(0, 8) };
}

export default async function DisputeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let dispute: DisputeItem;
  try {
    dispute = await getDisputeById(id);
  } catch (error) {
    if (error instanceof ApiClientError && error.statusCode === 404) notFound();
    return <section className={styles.detail}>
      <QueueBackLink href="/disputes">← Disputes</QueueBackLink>
      <h1>Dispute</h1>
      <LoadFailure label="this case" error={error} retry="" />
    </section>;
  }

  const { filer, other } = disputeParties(dispute);
  const state = disputeStates[dispute.status];
  const canResolve = state?.canResolve && !dispute.resolution;
  const currency = dispute.capturedPayment?.currency ?? "CAD";
  const timelineEvents = buildDisputeTimeline(dispute);
  const evidence = dispute.evidence ?? [];
  const allocations = dispute.resolution?.recommendedRefundAllocation?.filter(
    (item) => item.recommendedRefundCents > 0,
  ) ?? [];
  const showRefundInstructions = dispute.status === "awaiting-refund" &&
    !dispute.resolution?.refundException && !dispute.resolution?.refundConfirmedCents;

  const captured = (
    <span>{dispute.capturedPayment ? <>Captured <strong>{formatAdminMoneyCents(dispute.capturedPayment.totalCents, currency)}</strong></> : "Capture unavailable"}</span>
  );
  const investigation = (
    <>
      <div className={styles.accounts}>
        <section>
          <div className={styles.byline}>
            <span>Filed by {dispute.filerType}</span>
            <AdminDateTime value={dispute.createdAt} />
          </div>
          {filer && <h2><RelatedLink href={`/users/${filer.userId}`}>{participantName(filer)}</RelatedLink></h2>}
          <p>{dispute.description?.trim() || "No description provided."}</p>
          {evidence.length > 0 && <><Heading size="2">Evidence ({evidence.length})</Heading><EvidenceRows items={evidence} /></>}
        </section>
        <section>
          <div className={styles.byline}>
            <span>{other ? `Response from ${other.role}` : "Other party’s response"}</span>
            {dispute.response && <AdminDateTime value={dispute.response.respondedAt} />}
          </div>
          {other && <h2><RelatedLink href={`/users/${other.userId}`}>{participantName(other)}</RelatedLink></h2>}
          <p>{dispute.response?.message ?? (canResolve
            ? "No answer yet. The other party can answer while the dispute is open."
            : "The other party did not answer.")}</p>
          {!!dispute.response?.evidence?.length && <>
            <Heading size="2">Evidence ({dispute.response.evidence.length})</Heading>
            <EvidenceRows items={dispute.response.evidence} />
          </>}
        </section>
      </div>

      <Card size="2" title="Timeline">
        <AdminTimeline events={timelineEvents} />
      </Card>

      <details className={styles.references}>
        <summary>Case references and contact details</summary>
        <DetailTable>
          <DetailRow label="Dispute ID">
            <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
              {dispute.id}
            </Text>
          </DetailRow>
          <DetailRow label="Booking">
            <RelatedLink href={`/bookings/${dispute.bookingId}`}>
              <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                {dispute.bookingId}
              </Text>
            </RelatedLink>
          </DetailRow>
          <DetailRow label="Category">{dispute.category}</DetailRow>
          <DetailRow label="Filer">
            {dispute.filerType} ·{" "}
            <RelatedLink href={`/users/${dispute.filerId}`}>
              <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                {dispute.filerId}
              </Text>
            </RelatedLink>
          </DetailRow>
          <DetailRow label="Filed"><AdminDateTime value={dispute.createdAt} /></DetailRow>
          <DetailRow label="Last updated"><AdminDateTime value={dispute.updatedAt} /></DetailRow>
        </DetailTable>

        <Grid columns={{ initial: "1", md: "2" }} gap="4">
          {dispute.customer ? <ParticipantCard title="Customer" participant={dispute.customer} /> : null}
          {dispute.welper ? <ParticipantCard title="Welper" participant={dispute.welper} /> : null}
        </Grid>
      </details>
    </>
  );
  const recorded = (
    <>
      {dispute.status === "awaiting-recovery" && dispute.recoveryTask ? (
        <Card size="2" title="Transfer recovery">
          <RefundReconcileAction currency={currency} disputeId={dispute.id} />
          <AdminWarningCallout
            message={dispute.recoveryTask.exceptionMessage || (dispute.recoveryTask.outstandingCents > 0
              ? "Check existing reversals in Stripe first. Recover only the outstanding balance. The case updates after Stripe confirms."
              : "Reversal covered. Refresh to verify the final outcome.")}
          />
          <DetailTable>
            <DetailRow label="Still to recover">{formatAdminMoneyCents(dispute.recoveryTask.outstandingCents, currency)}</DetailRow>
            <DetailRow label="Required reversal">
              {formatAdminMoneyCents(dispute.recoveryTask.requiredReversalCents, currency)}
            </DetailRow>
            <DetailRow label="Recovered">
              {formatAdminMoneyCents(dispute.recoveryTask.recoveredCents, currency)}
            </DetailRow>
            <DetailRow label="Status">{formatAdminStatusLabel(dispute.recoveryTask.status)}</DetailRow>
            <DetailRow label="Stripe transfer">
              <Link href={dispute.recoveryTask.stripeDashboardUrl} target="_blank" rel="noopener noreferrer">
                {dispute.recoveryTask.stripeTransferId} ↗
              </Link>
            </DetailRow>
          </DetailTable>
        </Card>
      ) : null}
      {dispute.resolution ? (
        <Card size="2" title="Resolution on file">
          {dispute.resolution.refundException ? (
            <AdminWarningCallout
              message={
                <>
                  <Text weight="bold">Finance exception.</Text> {dispute.resolution.refundException}
                </>
              }
            />
          ) : null}
          <DetailTable>
            <DetailRow label="Type">{formatAdminStatusLabel(dispute.resolution.resolutionType)}</DetailRow>
            <DetailRow label="Decision recorded">
              <AdminDateTime value={dispute.resolution.resolvedAt} />
            </DetailRow>
            {dispute.resolution.resolvedById ? (
              <DetailRow label="Recorded by">
                <RelatedLink href={`/users/${dispute.resolution.resolvedById}`}>
                  <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                    {dispute.resolution.resolvedById}
                  </Text>
                </RelatedLink>
              </DetailRow>
            ) : null}
            {dispute.resolution.refundAmount != null ? (
              <DetailRow label="Refund amount (recorded)">
                {formatAdminMoneyCents(Math.round(dispute.resolution.refundAmount * 100), currency)}
              </DetailRow>
            ) : null}
            {dispute.resolution.refundStatus ? (
              <DetailRow label="Stripe refund">{formatAdminStatusLabel(dispute.resolution.refundStatus)}</DetailRow>
            ) : null}
            {dispute.resolution.workflowStatus ? (
              <DetailRow label="Workflow">{formatAdminStatusLabel(dispute.resolution.workflowStatus)}</DetailRow>
            ) : null}
            {dispute.resolution.refundTargetCents != null ? (
              <DetailRow label="Additional refund target">
                {formatAdminMoneyCents(dispute.resolution.refundTargetCents, currency)}
              </DetailRow>
            ) : null}
            {dispute.resolution.refundConfirmedCents != null ? (
              <DetailRow label="Confirmed after decision">
                {formatAdminMoneyCents(dispute.resolution.refundConfirmedCents, currency)}
              </DetailRow>
            ) : null}
            {dispute.resolution.refundBaselineCents != null ? (
              <DetailRow label="Already refunded at decision">
                {formatAdminMoneyCents(dispute.resolution.refundBaselineCents, currency)}
              </DetailRow>
            ) : null}
            {dispute.resolution.pendingBookingOutcome ? (
              <DetailRow label="Booking outcome after confirmation">
                {formatAdminStatusLabel(dispute.resolution.pendingBookingOutcome)}
              </DetailRow>
            ) : null}
            {dispute.resolution.stripeLastSyncedAt ? (
              <DetailRow label="Last Stripe refresh">
                <AdminDateTime value={dispute.resolution.stripeLastSyncedAt} />
              </DetailRow>
            ) : null}
            {dispute.resolution.notes ? (
              <DetailRow label="Internal notes">
                <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
                  {dispute.resolution.notes}
                </Text>
              </DetailRow>
            ) : null}
          </DetailTable>
          {dispute.status === "awaiting-refund" && !!dispute.resolution.refundConfirmedCents && (
            <AdminWarningCallout message="Some funds are already confirmed. Refresh Stripe and check pending refunds before issuing any remaining amount." />
          )}
          {showRefundInstructions && allocations.length > 0 ? (
            <Flex direction="column" gap="2" mt="3">
              <Text size="2" weight="bold">
                Check pending refunds in Stripe before issuing funds
              </Text>
              {allocations.map((allocation) => (
                <Card key={allocation.chargeId} size="1">
                  <Flex direction="column" gap="1">
                    <Text size="2">
                      Planned {formatAdminMoneyCents(allocation.recommendedRefundCents, currency)} on charge{" "}
                      <Text style={{ fontFamily: "ui-monospace, monospace" }}>{allocation.chargeId}</Text>
                    </Text>
                    <Text size="1" color="gray">
                      Captured {formatAdminMoneyCents(allocation.capturedCents, currency)}; already refunded{" "}
                      {formatAdminMoneyCents(allocation.refundedCents, currency)}
                    </Text>
                    <Link href={allocation.stripeDashboardUrl} target="_blank" rel="noopener noreferrer">
                      Open payment in Stripe
                    </Link>
                  </Flex>
                </Card>
              ))}
            </Flex>
          ) : null}
          {dispute.status === "awaiting-refund" || (dispute.status === "awaiting-recovery" && !dispute.recoveryTask) ? (
            <Flex mt="3" gap="3" wrap="wrap">
              <RefundReconcileAction currency={currency} disputeId={dispute.id} />
              {dispute.resolution.refundException && dispute.resolution.refundConfirmedCents != null ? (
                <AcceptRefundedAmountAction
                  key={dispute.resolution.refundConfirmedCents}
                  disputeId={dispute.id}
                  amountCents={dispute.resolution.refundConfirmedCents}
                  currency={currency}
                />
              ) : null}
            </Flex>
          ) : null}
        </Card>
      ) : null}
      <CaseFooter />
    </>
  );

  return (
    <Flex direction="column" gap="4" className={styles.detail}>
      <nav className={styles.actions} aria-label="Return to records">
        <RecordTrail /><QueueBackLink href="/disputes">← Disputes</QueueBackLink>
      </nav>

      <header className={styles.caseHeader}>
        <div className={styles.tags}>
          <DisputeStatusBadge status={dispute.status} />
          {formatAdminStatusLabel(dispute.category)}
          {dispute.bookingStatus && <span>Booking · {formatAdminStatusLabel(dispute.bookingStatus)}</span>}
        </div>
        <h1>{dispute.subject}</h1>
        <div className={styles.actions}>
          <Link className={styles.related} href={`/audit-logs?disputeId=${dispute.id}`}>Case audit log</Link>
          <RelatedLink className={styles.related} href={`/bookings/${dispute.bookingId}`}>Open booking</RelatedLink>
          <RelatedLink className={styles.related} href={`/users/${dispute.filerId}`}>View filer</RelatedLink>
        </div>
      </header>

      {canResolve ? null : dispute.status === "resolved" ? (
        <AdminSuccessCallout message={state.message} />
      ) : dispute.resolution?.refundException ? (
        <AdminWarningCallout message="Ask finance to review the exception before any further Stripe action." />
      ) : (
        <AdminInfoCallout message={state?.message ?? "Unknown dispute status. Check with support before acting."} />
      )}

      {dispute.bookingCancelledWithOpenDispute ? (
        <AdminWarningCallout
          message={
            <>
              <Text weight="bold">Cancelled while disputed.</Text> This booking was cancelled before the dispute was
              closed. The booking will stay cancelled.
            </>
          }
        />
      ) : null}

      {canResolve ? (
        <ResolutionForm key={`${dispute.id}:${dispute.updatedAt}:${dispute.bookingStatus}:${dispute.status}`}
          dispute={dispute} captured={captured}>{investigation}</ResolutionForm>
      ) : (
        <CaseWorkspace decision={recorded} summary={<>
          {captured}
          {dispute.status === "awaiting-recovery" && dispute.recoveryTask ? (
            <span>Outstanding <strong>{formatAdminMoneyCents(dispute.recoveryTask.outstandingCents, currency)}</strong></span>
          ) : dispute.resolution?.refundTargetCents != null ? (
            <span>Confirmed <strong>{formatAdminMoneyCents(dispute.resolution.refundConfirmedCents ?? 0, currency)} of {formatAdminMoneyCents(dispute.resolution.refundTargetCents, currency)}</strong></span>
          ) : <strong>{state?.label}</strong>}
          {(dispute.resolution || dispute.recoveryTask) && <a href="#decision">View outcome ↓</a>}
        </>}>{investigation}</CaseWorkspace>
      )}
    </Flex>
  );
}

/** Evidence references: a link when the file can be opened, the raw key or message id otherwise. */
function EvidenceRows({ items }: { items: DisputeEvidenceItem[] }) {
  return (
    <DetailTable>
      {items.map((item, index) => (
        <DetailRow key={item.id ?? item.key ?? item.messageId ?? index} label={item.type}>
          {item.type === "file" && item.key ? (
            item.signedUrl ? (
              <Link href={item.signedUrl} target="_blank" rel="noopener noreferrer">
                <Text size="2">
                  Open file {index + 1} ↗
                </Text>
              </Link>
            ) : (
              <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                {item.key}
              </Text>
            )
          ) : item.messageId || item.id ? (
            <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
              Message {item.messageId ?? item.id}
            </Text>
          ) : (
            <Text size="2" color="gray">
              —
            </Text>
          )}
        </DetailRow>
      ))}
    </DetailTable>
  );
}
