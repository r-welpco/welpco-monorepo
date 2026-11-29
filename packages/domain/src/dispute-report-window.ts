/** Structural subset of a booking the dispute/messaging window reads. */
export interface DisputeWindowBooking {
  status: string;
  /** Last moment to file a problem report after completion; null while in progress. */
  disputeReportDeadlineAt?: string | null;
}

const PRE_COMPLETION_MESSAGING_STATUSES = new Set([
  "pending",
  "accepted",
  "in_progress",
  "disputed",
]);

function isWithinParticipantDeadline(booking: DisputeWindowBooking): boolean {
  const deadline = booking.disputeReportDeadlineAt;
  if (!deadline) return false;
  return Date.now() <= new Date(deadline).getTime();
}

/** True when the participant may still open the report-a-problem flow. */
export function canReportDisputeForBooking(booking: DisputeWindowBooking): boolean {
  if (booking.status === "in_progress") {
    return true;
  }
  return isWithinParticipantDeadline(booking);
}

/** True when the participant may still message the other party. */
export function canMessageBookingParticipant(booking: DisputeWindowBooking): boolean {
  if (PRE_COMPLETION_MESSAGING_STATUSES.has(booking.status)) {
    return true;
  }
  return isWithinParticipantDeadline(booking);
}
