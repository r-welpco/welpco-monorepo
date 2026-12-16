"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight, ArrowUpRight, CalendarDays, ChartNoAxesCombined, ClipboardList, Users, CalendarCheck, ChevronRight, CircleAlert, CircleCheck, Clock3, CreditCard, FileWarning,
  Headset, Landmark, MessagesSquare, PauseCircle, RefreshCw, RotateCcw, ShieldAlert, UserCheck, UserPen, Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { AdminPageHeader } from "@/components/admin-page-header";
import { Contours } from "@/components/contours";
import { useAdminTimeZone } from "@/components/providers/admin-time-zone-provider";
import { ApiClientError } from "@/lib/api/client";
import { formatPayoutDate } from "@/lib/payout-dates";
import { getAdminDashboardSnapshot, type AdminDashboardSnapshot } from "@/lib/services/admin-dashboard-service";
import { getPayoutUpcoming } from "@/lib/services/admin-payouts-service";
import ui from "@/components/primitives.module.css";
import styles from "./dashboard.module.css";

function money(cents: number, currency = "CAD") {
  return new Intl.NumberFormat("en-CA", { style: "currency", currency }).format(cents / 100);
}

type Queue = {
  href: string;
  label: string;
  count: number;
  reason: string;
  action: string;
  Icon: LucideIcon;
  filed?: string | null;
};

function queues({ users, bookings, paymentOperations: ops, disputes, supportTickets }: AdminDashboardSnapshot) {
  const oldest = disputes.oldestFiledAt;
  const groups: { title: string; tone: string; rows: Queue[] }[] = [
    {
      title: "Needs attention", tone: "urgent",
      rows: [
        { label: "Escalated disputes", count: disputes.escalated, filed: oldest?.escalated, Icon: CircleAlert,
          reason: "Specialist review required", action: "Check escalation", href: "/disputes?status=escalated" },
        { label: "Open support tickets", count: supportTickets.open, Icon: Headset,
          reason: "Review new requests and reports", action: "Open inbox", href: "/support-tickets?status=open" },
        { label: "Open disputes", count: disputes.open, filed: oldest?.open, Icon: MessagesSquare,
          reason: "A decision is needed", action: "Review cases", href: "/disputes?status=open" },
        { label: "Refunds to issue in Stripe", count: ops.awaitingRefunds, filed: oldest?.awaitingRefund, Icon: RotateCcw,
          reason: "Check refund progress before issuing funds", action: "Check refunds", href: "/disputes?status=awaiting-refund" },
        { label: "Transfers to reverse", count: ops.transferRecoveries, Icon: Landmark,
          reason: "Outstanding balance after a refund", action: "Review transfers", href: "/payouts#recoveries" },
        { label: "Payout exceptions", count: ops.payoutExceptions, Icon: Wallet,
          reason: "Failed transfers or missing Stripe data", action: "Inspect payouts", href: "/payouts/exceptions" },
        { label: "Failed background checks", count: users.welpersBgFailed, Icon: ShieldAlert,
          reason: "Account eligibility needs review", action: "Review accounts", href: "/users?accountType=Welper&backgroundCheckStatus=Failed" },
      ],
    },
    {
      title: "Waiting on others", tone: "waiting",
      rows: [
        { label: "Card authorization failures", count: ops.authorizationFailures, Icon: CreditCard,
          reason: "Payment needs customer or bank action", action: "Check bookings", href: "/bookings?paymentIssue=true" },
        { label: "Tax calculation failures", count: ops.taxFailures, Icon: FileWarning,
          reason: "Stripe tax processing is incomplete", action: "Inspect failures", href: "/payouts#tax-failures" },
        { label: "Background checks in progress", count: users.welpersBgInProgress, Icon: Clock3,
          reason: "Waiting for verification results", action: "View checks", href: "/users?accountType=Welper&backgroundCheckStatus=In+Progress" },
        { label: "Incomplete signups", count: users.welpersSignupIncomplete, Icon: UserPen,
          reason: "Welpers still need to finish setup", action: "View signups", href: "/users?accountType=Welper&signupCompleted=false" },
      ],
    },
    {
      title: "Follow-up", tone: "routine",
      rows: [
        { label: "Support in progress", count: supportTickets.inProgress, Icon: Headset,
          reason: "Follow up on existing tickets", action: "Follow up", href: "/support-tickets?status=in_progress" },
        { label: "Disputes in review", count: disputes.inReview, filed: oldest?.inReview, Icon: MessagesSquare,
          reason: "Investigation in progress", action: "Continue review", href: "/disputes?status=in-review" },
        { label: "Bookings on hold for a dispute", count: bookings.currentlyDisputed, Icon: PauseCircle,
          reason: "A dispute is blocking completion", action: "View bookings", href: "/bookings?status=disputed" },
        { label: "Pending activation", count: users.welpersPending, Icon: UserCheck,
          reason: "Welper accounts awaiting activation", action: "Check readiness", href: "/users?accountType=Welper&status=Pending" },
      ],
    },
  ];
  return groups;
}

// Measure from filing, not from the last update or a presumed change of status.
function filedAge(start: string, asOf: string) {
  const minutes = Math.floor((Date.parse(asOf) - Date.parse(start)) / 60000);
  if (!Number.isFinite(minutes) || minutes < 0) return null;
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`;
}

function Worklist({ groups, asOf }: { groups: ReturnType<typeof queues>; asOf: string }) {
  return groups.map(({ title, tone, rows }) => {
    const active = rows.filter(({ count }) => count > 0);
    if (tone !== "urgent" && !active.length) return null;
    return (
      <section key={tone} className={`${ui.surface} ${styles.panel}`} data-tone={tone}>
        <h2>{title}</h2>
        {!active.length && (
          <div className={styles.clear}>
            <CircleCheck size={24} /> No urgent work in this update.
          </div>
        )}
        {active.map(({ label, count, reason, filed, Icon, href, action }, index) => {
          const age = filed && filedAge(filed, asOf);
          return (
            <Link prefetch={tone === "urgent" && index === 0 ? null : false} key={href} href={href} className={styles.row}>
              <span className={styles.tile}><Icon size={19} /></span>
              <span className={styles.copy}>
                <strong>{label} <b>{count.toLocaleString("en-CA")}</b></strong>
                <small>{reason}</small>
                {age && <span className={styles.age} title={filed ?? undefined}><Clock3 size={13} />Oldest case filed {age}</span>}
              </span>
              <span className={styles.action}>{action} <ArrowRight size={15} /></span>
            </Link>
          );
        })}
      </section>
    );
  });
}

function Marketplace({ snapshot }: { snapshot: AdminDashboardSnapshot }) {
  const { users, bookings, payments } = snapshot;
  return (
    <section className={`${ui.surface} ${styles.metrics}`} aria-label="Marketplace">
      <Link prefetch={false} href="/bookings">
        <span><CalendarDays />New bookings</span>
        <strong>{bookings.createdLast24h.toLocaleString("en-CA")}</strong>Last 24 hours
      </Link>
      <Link prefetch={false} href="/reports/operations/revenue">
        <span><Wallet />Captured · {payments.currency.toUpperCase()}</span>
        <strong>{money(payments.capturedCentsLast7d, payments.currency)}</strong>Last 7 days
      </Link>
      <Link prefetch={false} href="/users?accountType=Welper&discoverable=true">
        <span><UserCheck />Ready for jobs</span>
        <strong>{users.welpersDiscoverable.toLocaleString("en-CA")}</strong>Of {users.welpers.toLocaleString("en-CA")} welpers
      </Link>
      <Link prefetch={false} href="/users?accountType=Customer">
        <span><Users />Customers</span>
        <strong>{users.customers.toLocaleString("en-CA")}</strong>Total accounts
      </Link>
    </section>
  );
}

function AccountStatus({ users }: Pick<AdminDashboardSnapshot, "users">) {
  return (
    <details className={styles.accounts}>
      <summary>Account status</summary>
      {Object.entries({
        Active: users.activeUsers, Pending: users.pendingUsers,
        Suspended: users.suspendedUsers, Deactivated: users.deactivatedUsers,
      }).map(([status, count]) => (
        <Link prefetch={false} key={status} href={`/users?status=${status}`}>{status} <b>{count.toLocaleString("en-CA")}</b></Link>
      ))}
    </details>
  );
}

function Updated({ at }: { at: number | string }) {
  const timeZone = useAdminTimeZone() ?? "UTC";
  const date = new Date(at);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone });
  const today = day.format(date) === day.format(new Date());
  return <time dateTime={date.toISOString()} className={styles.updated}>
    Updated {new Intl.DateTimeFormat("en-CA", {
      timeZone, hour: "numeric", minute: "2-digit", timeZoneName: "short",
      ...(!today && { month: "short", day: "numeric" }),
    }).format(date)}
  </time>;
}

function FailedSection({ label, retry, busy, cached }: {
  label: string; retry: () => void; busy: boolean; cached: boolean;
}) {
  return (
    <div className={styles.failure} role="alert">
      <strong>{label} {cached ? "could not refresh. Showing earlier data." : "unavailable."}</strong>
      <button type="button" className={ui.outline} disabled={busy} onClick={retry}>{busy ? "Retrying…" : "Retry"}</button>
    </div>
  );
}

export function DashboardLive() {
  const zone = useAdminTimeZone();
  const dashboard = useQuery({
    queryKey: ["adminDashboard"],
    queryFn: async () => {
      const data = await getAdminDashboardSnapshot();
      // A missing count must never clear an operator's queue.
      if (!data?.payments || !Number.isFinite(Date.parse(data.generatedAt)) ||
          queues(data).some(({ rows }) => rows.some(({ count }) => !Number.isInteger(count) || count < 0))) {
        throw new Error("Incomplete work queues");
      }
      return data;
    },
    retry: false,
    refetchOnWindowFocus: false, refetchOnMount: "always",
  });
  const upcoming = useQuery({
    queryKey: ["adminPayoutUpcoming"],
    queryFn: async () => {
      const data = await getPayoutUpcoming();
      if (!data || !Number.isFinite(Date.parse(data.payoutDate)) || !Number.isInteger(data.eligibleWelperNetCents)) {
        throw new Error("Incomplete payout preview");
      }
      return data;
    },
    retry: false,
    refetchOnWindowFocus: false, refetchOnMount: "always",
  });
  const snapshot = dashboard.data;
  const groups = snapshot ? queues(snapshot) : [];
  const payout = upcoming.data;
  const refreshing = dashboard.isFetching || upcoming.isFetching;
  const expired = [dashboard.error, upcoming.error].some(
    (error) => error instanceof ApiClientError && (error.statusCode === 401 || error.statusCode === 403),
  );
  if (expired) return (
    <div className={styles.failure} role="alert">
      <strong>Admin access could not be verified. Sign in again.</strong>
      <button type="button" className={ui.outline} onClick={() => void signOut({ redirectTo: "/login" })}>Sign in</button>
    </div>
  );

  return (
    <div className={styles.home}>
      <AdminPageHeader title="Today"
        description={zone ? new Intl.DateTimeFormat("en-CA", { timeZone: zone, weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(new Date()) : undefined}
        actions={<>
          <span role="status">{snapshot && <Updated at={snapshot.generatedAt} />}</span>
          <button type="button" className={ui.outline} onClick={() => {
            void dashboard.refetch();
            void upcoming.refetch();
          }} disabled={refreshing}><RefreshCw size={15} />{refreshing ? "Refreshing…" : "Refresh"}</button>
        </>}
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          {dashboard.isError && <FailedSection label="Queues and marketplace" busy={dashboard.isFetching}
            retry={() => void dashboard.refetch()} cached={!!snapshot} />}
          {dashboard.isPending && <div className={`${ui.surface} ${styles.loading}`} role="status">Loading work queues…</div>}
          {snapshot && <Worklist groups={groups} asOf={snapshot.generatedAt} />}
          {!snapshot && dashboard.isError && (
            <section className={`${ui.surface} ${styles.panel} ${styles.reports}`}>
              <h2>Check queues directly</h2>
              <Link prefetch={false} href="/disputes?status=escalated">Escalated disputes <ChevronRight size={16} /></Link>
              <Link prefetch={false} href="/disputes?status=open">Open disputes <ChevronRight size={16} /></Link>
              <Link prefetch={false} href="/bookings?paymentIssue=true">Card authorization failures <ChevronRight size={16} /></Link>
            </section>
          )}
        </div>
        {snapshot && <Marketplace snapshot={snapshot} />}
        <div className={styles.stack}>
          {upcoming.isError && <FailedSection label="Next payout" busy={upcoming.isFetching}
            retry={() => void upcoming.refetch()} cached={!!payout} />}
          {upcoming.isPending && <div className={`${ui.surface} ${styles.loading}`} role="status">Loading next payout…</div>}
          {payout && (
            <section className={styles.payout}>
              <div className={styles.art} aria-hidden><Contours /></div>
              <h2><CalendarCheck size={18} /> Next payout · CAD</h2>
              <strong>{money(payout.eligibleWelperNetCents)}</strong>
              <small>{formatPayoutDate(payout.payoutDate)} · {payout.eligibleWelperCount} {payout.eligibleWelperCount === 1 ? "welper" : "welpers"}</small>
              <small>{payout.eligiblePendingCount} {payout.eligiblePendingCount === 1 ? "booking" : "bookings"} · {payout.existingBatchStatus ?? "No batch yet"}</small>
              <div className={styles.payoutActions}><Link prefetch={false} href="/payouts">Open payouts <ArrowRight size={16} /></Link>
                <Updated at={upcoming.dataUpdatedAt} /></div>
            </section>
          )}
          <section className={`${ui.surface} ${styles.panel} ${styles.reports}`}>
            <h2>Reports and activity</h2>
            <Link prefetch={false} href="/reports/welper-categories"><ChartNoAxesCombined />Welpers by service category <ArrowUpRight /></Link>
            <Link prefetch={false} href="/reports/operations/welper-onboarding"><UserCheck />Onboarding report <ArrowUpRight /></Link>
            <Link prefetch={false} href="/audit-logs"><ClipboardList />Audit log <ArrowUpRight /></Link>
            {snapshot && <AccountStatus users={snapshot.users} />}
          </section>
        </div>
      </div>
    </div>
  );
}
