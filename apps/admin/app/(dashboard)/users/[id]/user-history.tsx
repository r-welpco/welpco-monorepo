"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { SignInAgain } from "@/components/sign-in-again";
import { useState } from "react";
import { AdminDateTime } from "@/components/admin-date-time";
import { RelatedLink } from "@/components/queue-navigation";
import styles from "@/components/detail.module.css";
import { formatAdminMoneyCents, formatAdminMoneyMajor, formatScheduledDay, formatRecordStatus as label } from "@/lib/admin-format";
import { paymentIssue } from "@/lib/booking-detail-utils";
import { apiClient, ApiClientError } from "@/lib/api/client";
import type { AdminAuditEntry } from "@/lib/services/admin-audit-service";
import { searchAdminBookings } from "@/lib/services/admin-booking-service";
import type { AdminJobListItem } from "@/lib/services/admin-job-service";

type Payment = {
  id: string; bookingId: string; paymentKind: string; amountCents: number; currency: string;
  capturedAmountCents: number | null; refundedAmountCents: number | null; status: string; createdAt: string;
};
const sections = { bookings: "Bookings", jobs: "Jobs", payments: "Payments", audit: "Audit" };
type Section = keyof typeof sections;
type HistoryPage<T> = { data: T[]; total: number; totalPages: number };
type Row = { id: string; href?: string; title: string; detail: string; date: string; status: string };
const actions: Record<string, string> = {
  "admin.user.status": "Account status changed", "admin.user.unlock": "Account unlocked",
  "admin.user.background_check": "Background check updated", "admin.user.profile_flags": "Profile flags changed",
};

async function loadHistory(id: string, role: string, section: Section, page: number): Promise<HistoryPage<Row>> {
  if (section === "bookings") {
    const response = await searchAdminBookings({
      page, limit: 5, ...(role === "Welper" ? { welperId: id } : { customerId: id }),
    });
    return { ...response, data: response.data.map((b) => ({
      id: b.id, href: "/bookings/" + b.id, title: (b.offeringLabel || "Booking") + " #" + b.id.slice(0, 8),
      detail: [role === "Welper" ? b.customerFirstName : b.welperDisplayName, formatAdminMoneyMajor(b.totalPrice)].filter(Boolean).join(" · "),
      date: formatScheduledDay(b.scheduledDate) || "Unscheduled", status: b.status === "accepted" && paymentIssue(b) ? "Payment issue" : label(b.status),
    })) };
  }
  const path = "/api/admin/users/" + encodeURIComponent(id) + "/" + section;
  if (section === "jobs") {
    const response = await apiClient.get<HistoryPage<AdminJobListItem>>(path, { params: { page } });
    return { ...response, data: response.data.map((job) => ({
      id: job.id, href: "/jobs/" + job.id, title: job.title, date: formatScheduledDay(job.scheduledDate) ?? "Unscheduled",
      detail: job.customerId === id ? "Posted" : "Applied", status: label(job.status),
    })) };
  }
  if (section === "payments") {
    const response = await apiClient.get<HistoryPage<Payment>>(path, { params: { page } });
    return { ...response, data: response.data.map((p) => ({
      id: p.id, href: "/bookings/" + p.bookingId, title: "Booking #" + p.bookingId.slice(0, 8),
      detail: [p.paymentKind === "hold" ? "Authorization" : "Additional charge",
        formatAdminMoneyCents(p.capturedAmountCents ?? p.amountCents, p.currency),
        p.refundedAmountCents ? formatAdminMoneyCents(p.refundedAmountCents, p.currency) + " refunded" : null,
      ].filter(Boolean).join(" · "),
      date: p.createdAt, status: label(p.status),
    })) };
  }
  const response = await apiClient.get<HistoryPage<AdminAuditEntry>>(path, { params: { page } });
  return { ...response, data: response.data.map((entry) => {
    const meta = entry.metadata;
    const status = [meta?.previousStatus, meta?.status].filter((v) => typeof v === "string").join(" → ");
    return { id: entry.id, title: actions[entry.action] || entry.action,
      detail: "Admin #" + entry.actorUserId.slice(0, 8) + (typeof meta?.reasonCode === "string" ? " · " + label(meta.reasonCode) : ""),
      date: entry.createdAt, status };
  }) };
}

export function UserHistory({ id, role }: { id: string; role: string }) {
  const [section, select] = useState<Section>(role === "Admin" ? "audit" : "bookings");
  const [page, setPage] = useState(1);
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["user-history", id, role, section, page],
    queryFn: () => loadHistory(id, role, section, page), retry: false, gcTime: 0,
  });
  const expired = error instanceof ApiClientError && error.statusCode === 401;
  return <section className={styles.panel} aria-label="Account history">
    <div className={styles.tabs}>
      {(Object.keys(sections) as Section[]).map((key) =>
        <button type="button" key={key} aria-pressed={key === section} onClick={() => { select(key); setPage(1); }}>
          {sections[key]}
        </button>)}
    </div>
    {section === "payments" && <p>Booking charges and refunds. Welper payouts are tracked separately.</p>}
    {error ? <p role="alert">{expired ? <>Your session expired. <SignInAgain /></> :
      <>Could not load {sections[section].toLowerCase()}. <button type="button" onClick={() => void refetch()}>Retry</button></>}</p>
      : !data ? <p className={styles.pending} role="status">Loading {sections[section].toLowerCase()}…</p> :
        <>
          <p role="status">{data.total ? sections[section] + " · " + data.total : "No " + (section === "audit" ? "account changes" : sections[section].toLowerCase()) + " recorded."}</p>
          {data.data.map((row) => {
            const content = <>
              <span><strong>{row.title}</strong><small>{row.detail}</small></span>
              <span>
                {row.status === "Payment issue" ? <strong style={{ color: "var(--red-11)" }}>{row.status}</strong> : row.status}
                <small>{section === "audit" || section === "payments"
                  ? <AdminDateTime value={row.date} dateOnly /> : row.date || "Unscheduled"}</small>
              </span>
            </>;
            return row.href ? <RelatedLink key={row.id} className={styles.row} href={row.href}>{content}<ArrowUpRight size={16} /></RelatedLink>
              : <div className={styles.row} key={row.id}>{content}</div>;
          })}
          {(data.totalPages > 1 || page > 1) && <div className={styles.paging}>
            <button disabled={isFetching || page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} of {data.totalPages}</span>
            <button disabled={isFetching || page >= data.totalPages} onClick={() => setPage(page + 1)}>Next</button>
          </div>}
        </>}
  </section>;
}
