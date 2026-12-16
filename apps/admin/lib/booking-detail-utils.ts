import { formatAdminStatusLabel } from "@/lib/admin-format";
import type { AdminTimelineEvent } from "@/components/admin-timeline";
import type { AdminBookingDetail, BookingLinks } from "@/lib/services/admin-booking-service";

export function buildBookingTimeline(booking: AdminBookingDetail, links?: BookingLinks): AdminTimelineEvent[] {
  const events: AdminTimelineEvent[] = [
    { id: "created", label: "Created", timestamp: booking.createdAt ?? null },
  ];

  if (booking.acceptedAt) {
    events.push({ id: "accepted", label: "Accepted", timestamp: booking.acceptedAt });
  }
  if (booking.checkedInAt) {
    events.push({ id: "checkedIn", label: "Checked in", timestamp: booking.checkedInAt });
  }
  if (booking.checkedOutAt) {
    events.push({ id: "checkedOut", label: "Checked out", timestamp: booking.checkedOutAt });
  }
  const receipt = booking.serviceReceipt;
  if (receipt?.confirmedAt) {
    events.push({ id: "receipt", label: "Receipt confirmed" + evidence(receipt.evidenceFiles?.length), timestamp: receipt.confirmedAt });
  }
  if (receipt?.sentToCustomerAt) {
    events.push({ id: "receiptSent", label: "Receipt sent to customer", timestamp: receipt.sentToCustomerAt });
  }
  if (booking.paymentAuthorizationLastAttemptAt) {
    events.push({ id: "auth", label: "Last authorization attempt", timestamp: booking.paymentAuthorizationLastAttemptAt });
  }
  for (const d of links?.disputes ?? []) {
    events.push({ id: d.id, label: "Dispute filed · " + d.subject + evidence(d.evidenceCount), timestamp: d.createdAt, tone: "danger" });
    if (d.respondedAt) events.push({
      id: d.id + "-reply", label: "Dispute response" + evidence(d.responseEvidenceCount), timestamp: d.respondedAt,
    });
  }
  if (booking.completedAt) {
    events.push({
      id: "completed",
      label: "Completed",
      timestamp: booking.completedAt,
      tone: "success",
    });
  }
  if (booking.cancelledAt) {
    events.push({
      id: "cancelled",
      label: "Cancelled",
      timestamp: booking.cancelledAt,
      tone: "danger",
    });
  }
  if (booking.declinedAt) {
    events.push({
      id: "declined",
      label: "Declined",
      timestamp: booking.declinedAt,
      tone: "danger",
    });
  }

  return events.filter((event) => event.timestamp).sort((a, b) => {
    const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
    const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
    return ta - tb;
  });
}

function evidence(count?: number) {
  return count ? " · " + count + (count === 1 ? " evidence item" : " evidence items") : "";
}

export function paymentIssue(booking: AdminBookingDetail) {
  if (["cancelled", "declined"].includes(booking.status) && booking.paymentAuthorizationStatus === "canceled") return false;
  return !!booking.paymentAuthorizationRiskCode || ["failed", "requires_action", "canceled"].includes(booking.paymentAuthorizationStatus ?? "");
}

export function bookingLabel(value?: string | null) {
  return value ? formatAdminStatusLabel(value.charAt(0).toUpperCase() + value.slice(1)) : "—";
}

// A scheduled date is a calendar day at the service location, independent of the viewer's timezone.
const dayFormat = new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeZone: "UTC" });

export function bookingDay(value?: string | null) {
  if (!value) return null;
  const date = Date.parse(value);
  return Number.isNaN(date) ? value : dayFormat.format(date);
}

export function formatScheduleWindow(booking: AdminBookingDetail): string {
  const date = bookingDay(booking.scheduledDate);
  const start = booking.scheduledStartTime;
  const end = booking.scheduledEndTime;
  if (!date && !start && !end) return "—";
  const parts = [date ?? null, start && end ? `${start} – ${end}` : start ?? end ?? null].filter(
    Boolean,
  );
  return parts.join(" · ");
}
