import { Badge } from "@welpco/ui";
import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { AdminDateTime } from "@/components/admin-date-time";
import { PreviewInfo, RecordList } from "@/components/record-list";
import { RecordActions } from "@/components/record-tools";
import styles from "@/components/records.module.css";
import { formatAdminMoneyMajor, formatScheduledDay, formatRecordStatus, shortId } from "@/lib/admin-format";
import { invalidBookingFilter, PAGE_SIZE, readList, type SearchParams } from "@/lib/record-list";
import { searchAdminBookings, type AdminBookingDetail } from "@/lib/services/admin-booking-service";

export const metadata = { title: "Bookings" };

export const dynamic = "force-dynamic";

function BookingRow({ booking: b }: { booking: AdminBookingDetail }) {
  const color = ["completed", "payment_released"].includes(b.status) ? "green"
    : b.status === "disputed" ? "amber" : ["cancelled", "declined", "no_show"].includes(b.status) ? "red" : "blue";
  const status = <Badge highContrast color={color}>{formatRecordStatus(b.status)}</Badge>;
  const date = formatScheduledDay(b.scheduledDate);
  const time = [b.scheduledStartTime, b.scheduledEndTime].filter(Boolean).join("–");
  const amount = formatAdminMoneyMajor(b.totalPrice, "CAD");
  const issue = b.status === "accepted" && (b.paymentAuthorizationRiskCode != null ||
    ["failed", "requires_action", "canceled"].includes(b.paymentAuthorizationStatus ?? ""));
  const identity = (
    <div className={styles.identity}>
      <span className={styles.calendar}><CalendarDays size={20} /></span>
      <div>
        <strong>{b.offeringLabel || "Booking"} <span className={styles.ref}>#{b.id.slice(0, 8)}</span></strong>
        <small>
          {b.customerFirstName || (b.customerId ? "Customer " + shortId(b.customerId) : "Customer")}
          {" → "}{b.welperDisplayName || (b.welperId ? "Welper " + shortId(b.welperId) : "Unassigned")}
        </small>
      </div>
    </div>
  );
  return (
    <li className={`${styles.row} ${styles.booking}`}>
      {identity}
      <div className={styles.status}>{status}</div>
      <div className={styles.context}>
        <span>{date || "Unscheduled"}</span>
        <small>{[time, b.timezoneName].filter(Boolean).join(" · ")}</small>
      </div>
      <div className={styles.amount} data-warning={issue}>
        <strong>{amount}</strong><small>{issue ? "Payment issue" : formatRecordStatus(b.paymentPhase || b.paymentAuthorizationStatus)}</small>
      </div>
      <RecordActions kind="bookings" id={b.id}>
        {identity}
        <PreviewInfo items={[
          ["Status", status], ["Booking ID", <code key="booking">{b.id}</code>],
          ["Scheduled", <span key="schedule">{[date, time].filter(Boolean).join(" · ") || "Unscheduled"}<small>{b.timezoneName}</small></span>],
          ["Customer", b.customerId && <Link key="customer" href={`/users/${b.customerId}`}>{b.customerFirstName}<code>{b.customerId}</code></Link>],
          ["Welper", b.welperId && <Link key="welper" href={`/users/${b.welperId}`}>{b.welperDisplayName}<code>{b.welperId}</code></Link>],
          ["Total", amount], ["Payment", formatRecordStatus(b.paymentPhase)], ["Authorization", formatRecordStatus(b.paymentAuthorizationStatus)],
          ["Payment risk", formatRecordStatus(b.paymentAuthorizationRiskCode)],
          ["Cutoff", <AdminDateTime key="cutoff" value={b.paymentAuthorizationDeadlineAt} />],
          ["Updated", <AdminDateTime key="updated" value={b.updatedAt} />],
          ["Created", <AdminDateTime key="created" value={b.createdAt} />],
        ]} />
      </RecordActions>
    </li>
  );
}

export default async function BookingsSearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const state = readList("bookings", await searchParams);
  const { filters, sort, offset } = state;
  let result;
  let error;
  const invalid = invalidBookingFilter(filters);
  if (!invalid) {
    try {
      result = await searchAdminBookings({
        ...filters, page: offset / PAGE_SIZE + 1, limit: PAGE_SIZE, paymentIssue: filters.paymentIssue === "true",
        sortBy: sort.sortBy === "scheduledDate" || sort.sortBy === "updatedAt" ? sort.sortBy : "createdAt",
        sortDir: sort.sortDir === "asc" ? "asc" : "desc",
      });
    } catch (e) {
      error = e;
    }
  }
  return (
    <RecordList kind="bookings" state={state} total={result?.total ?? 0} count={result?.data.length ?? 0} invalid={invalid} error={error}>
      {result?.data.map((booking) => <BookingRow key={booking.id} booking={booking} />)}
    </RecordList>
  );
}
