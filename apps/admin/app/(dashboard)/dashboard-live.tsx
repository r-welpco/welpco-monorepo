"use client";

import {
  Badge,
  Button,
  Card,
  Flex,
  Grid,
  Heading,
  Table,
  TableBody,
  TableCell,
  TableColumnHeaderCell,
  TableHeader,
  TableRow,
  Text,
} from "@welpco/ui";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useState, Fragment } from "react";
import { AdminErrorCallout } from "@/components/admin-callout";
import { AdminDateTime } from "@/components/admin-date-time";
import { formatAdminMoneyCents } from "@/lib/admin-format";
import { getAdminDashboardSnapshot, type AdminDashboardSnapshot } from "@/lib/services/admin-dashboard-service";
import { listAdminAuditLogs, type AdminAuditEntry } from "@/lib/services/admin-audit-service";
import { getPayoutUpcoming } from "@/lib/services/admin-payouts-service";
import styles from "./dashboard.module.css";

/** A headline number that links to the records behind it. */
function StatLink({ href, label, value, hint }: { href: string; label: string; value: string | number; hint?: string }) {
  return (
    <Link href={href} className={styles.statLink}>
      <Card size="2" className={styles.statCard}>
        <Flex direction="column" gap="1">
          <Text size="2" color="gray">
            {label}
          </Text>
          <Heading size="7" weight="bold" style={{ fontVariantNumeric: "tabular-nums" }}>
            {value}
          </Heading>
          {hint ? (
            <Text size="1" color="gray">
              {hint}
            </Text>
          ) : null}
        </Flex>
      </Card>
    </Link>
  );
}

interface QueueRow {
  href: string;
  label: string;
  hint?: string;
  value: number;
  /** Needs action today, as opposed to ordinary work in progress. */
  urgent?: boolean;
}

/** One line per queue: count, what it is, and a link to the records. */
function QueueList({ rows }: { rows: QueueRow[] }) {
  return (
    <Flex direction="column">
      {rows.map((row) => (
        <Link key={row.label} href={row.href} className={styles.row}>
          <Badge color={row.urgent ? "red" : "gray"} variant="soft" size="2" className={styles.count}>
            {row.value.toLocaleString("en-CA")}
          </Badge>
          <span className={styles.rowText}>
            <Text size="2" weight="medium">
              {row.label}
            </Text>
            {row.hint ? (
              <Text size="1" color="gray">
                {row.hint}
              </Text>
            ) : null}
          </span>
          <Text size="2" color="gray" aria-hidden>
            →
          </Text>
        </Link>
      ))}
    </Flex>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <Heading as="h2" size="3" mt="4">
      {children}
    </Heading>
  );
}

function AuditTable({ rows }: { rows: AdminAuditEntry[] }) {
  if (rows.length === 0) {
    return (
      <Text size="2" color="gray">
        No recent entries.
      </Text>
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableColumnHeaderCell>When</TableColumnHeaderCell>
          <TableColumnHeaderCell>Action</TableColumnHeaderCell>
          <TableColumnHeaderCell>Actor</TableColumnHeaderCell>
          <TableColumnHeaderCell>Details</TableColumnHeaderCell>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.id}>
            <TableCell style={{ whiteSpace: "nowrap" }}>
              <Text size="1"><AdminDateTime value={r.createdAt} /></Text>
            </TableCell>
            <TableCell>
              <Badge variant="soft" size="1">
                {r.action}
              </Badge>
            </TableCell>
            <TableCell>
              <Link href={`/users/${r.actorUserId}`}>
                <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                  {r.actorUserId.slice(0, 8)}…
                </Text>
              </Link>
            </TableCell>
            <TableCell style={{ maxWidth: 280, wordBreak: "break-word" }}>
              <Text size="1">{r.metadata ? JSON.stringify(r.metadata) : "—"}</Text>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function WelpersPerCategoryTable({
  rows,
  totalWelpers,
}: {
  rows: AdminDashboardSnapshot["welpersPerCategory"];
  totalWelpers: number;
}) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggleRow = useCallback((categoryId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  }, []);

  if (rows.length === 0) {
    return (
      <Text size="2" color="gray">
        No service categories configured yet.
      </Text>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableColumnHeaderCell>Category</TableColumnHeaderCell>
          <TableColumnHeaderCell style={{ width: 120 }}>Welpers</TableColumnHeaderCell>
          <TableColumnHeaderCell style={{ width: 100 }}>Share</TableColumnHeaderCell>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const share =
            totalWelpers > 0 ? `${Math.round((row.welperCount / totalWelpers) * 100)}%` : "—";
          const isExpanded = expandedIds.has(row.categoryId);
          const hasSubcategories = (row.subcategories ?? []).length > 0;

          return (
            <Fragment key={row.categoryId}>
              <TableRow
                onClick={hasSubcategories ? () => toggleRow(row.categoryId) : undefined}
                style={{ cursor: hasSubcategories ? "pointer" : undefined }}
              >
                <TableCell>
                  <Flex align="center" gap="2">
                    {hasSubcategories ? (
                      <Text size="1" color="gray" aria-hidden="true">
                        {isExpanded ? "▼" : "▶"}
                      </Text>
                    ) : null}
                    <Text size="2" weight="medium">
                      {row.categoryName}
                    </Text>
                  </Flex>
                </TableCell>
                <TableCell>
                  <Text size="2" weight="medium">
                    {row.welperCount}
                  </Text>
                </TableCell>
                <TableCell>
                  <Text size="1" color="gray">
                    {share}
                  </Text>
                </TableCell>
              </TableRow>
              {isExpanded
                ? (row.subcategories ?? []).map((sub) => {
                    const subShare =
                      totalWelpers > 0
                        ? `${Math.round((sub.welperCount / totalWelpers) * 100)}%`
                        : "—";
                    return (
                      <TableRow key={`${row.categoryId}-${sub.subcategoryId}`}>
                        <TableCell style={{ paddingLeft: "1.75rem" }}>
                          <Text size="1" color="gray">
                            {sub.subcategoryName}
                          </Text>
                        </TableCell>
                        <TableCell>
                          <Text size="1">{sub.welperCount}</Text>
                        </TableCell>
                        <TableCell>
                          <Text size="1" color="gray">
                            {subShare}
                          </Text>
                        </TableCell>
                      </TableRow>
                    );
                  })
                : null}
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function DashboardLive() {
  const dashboardQuery = useQuery({
    queryKey: ["adminDashboard"],
    queryFn: getAdminDashboardSnapshot,
    staleTime: 60_000,
  });

  const auditQuery = useQuery({
    queryKey: ["adminAuditRecent"],
    queryFn: () => listAdminAuditLogs({ page: 1, limit: 12 }),
    staleTime: 60_000,
  });

  const payoutQuery = useQuery({
    queryKey: ["adminPayoutUpcoming"],
    queryFn: () => getPayoutUpcoming(),
    staleTime: 60_000,
  });

  const snap = dashboardQuery.data;
  const payout = payoutQuery.data;
  const attention: QueueRow[] = snap
    ? [
        { href: "/disputes?status=escalated", label: "Escalated disputes", hint: "Highest-priority cases", value: snap.disputes.escalated, urgent: true },
        { href: "/disputes?status=open", label: "Open disputes", hint: "New cases awaiting review", value: snap.disputes.open, urgent: true },
        { href: "/disputes?status=awaiting-refund", label: "Refunds to issue in Stripe", hint: "Issue the refund, then refresh the dispute", value: snap.paymentOperations.awaitingRefunds, urgent: true },
        { href: "/bookings?paymentIssue=true", label: "Card authorization failures", hint: "Customer action or follow-up needed", value: snap.paymentOperations.authorizationFailures, urgent: true },
        { href: "/payouts", label: "Transfers to reverse", hint: "Reverse the listed amounts in Stripe", value: snap.paymentOperations.transferRecoveries, urgent: true },
        { href: "/payouts", label: "Payout exceptions", hint: "Stripe fee, tax or transfer state needs review", value: snap.paymentOperations.payoutExceptions, urgent: true },
        { href: "/bookings", label: "Tax calculation failures", hint: "Payout stays blocked while Stripe Tax retries", value: snap.paymentOperations.taxFailures, urgent: true },
        { href: "/users?accountType=Welper&backgroundCheckStatus=Failed", label: "Failed background checks", hint: "Review and decide on the account", value: snap.users.welpersBgFailed, urgent: true },
        { href: "/disputes?status=in-review", label: "Disputes in review", hint: "Being investigated", value: snap.disputes.inReview },
        { href: "/bookings?status=disputed", label: "Bookings on hold for a dispute", value: snap.bookings.currentlyDisputed },
      ].filter((row) => row.value > 0)
    : [];
  const err = dashboardQuery.error instanceof Error ? dashboardQuery.error.message : null;

  return (
    <Flex direction="column" gap="4">
      <Flex align="center" gap="4" wrap="wrap">
        <Button
          type="button"
          size="1"
          variant="soft"
          color="gray"
          onClick={() => {
            void dashboardQuery.refetch();
            void auditQuery.refetch();
            void payoutQuery.refetch();
          }}
          disabled={dashboardQuery.isFetching}
        >
          {dashboardQuery.isFetching ? "Refreshing…" : "Refresh"}
        </Button>
        {snap ? (
          <Text size="1" color="gray">
            Updated <AdminDateTime value={snap.generatedAt} />
          </Text>
        ) : null}
      </Flex>

      {err ? <AdminErrorCallout message={err} /> : null}

      {dashboardQuery.isLoading && !snap ? (
        <Text color="gray">Loading metrics…</Text>
      ) : null}

      {snap ? (
        <>
          <Card size="2">
            <Flex direction="column" gap="2">
              <Flex align="center" gap="2">
                <Heading as="h2" size="3">
                  Needs attention
                </Heading>
                {attention.length > 0 ? <Badge color="red">{attention.filter((row) => row.urgent).length || attention.length}</Badge> : null}
              </Flex>
              {attention.length === 0 ? (
                <Text size="2" color="green">
                  Nothing is waiting on you: no open disputes, payment problems or failed checks.
                </Text>
              ) : (
                <QueueList rows={attention} />
              )}
            </Flex>
          </Card>

          <Grid columns={{ initial: "1", xs: "2", md: "4" }} gap="3">
            <StatLink
              href="/bookings"
              label="New bookings, last 24 hours"
              value={snap.bookings.createdLast24h.toLocaleString("en-CA")}
            />
            <StatLink
              href="/reports/operations/revenue"
              label="Customer payments, last 7 days"
              value={formatAdminMoneyCents(snap.payments.capturedCentsLast7d, snap.payments.currency)}
            />
            <StatLink
              href="/users?accountType=Welper&discoverable=true"
              label="Welpers ready for jobs"
              value={snap.users.welpersDiscoverable.toLocaleString("en-CA")}
              hint={`of ${snap.users.welpers.toLocaleString("en-CA")} welpers`}
            />
            <StatLink
              href="/users?accountType=Customer"
              label="Customers"
              value={snap.users.customers.toLocaleString("en-CA")}
            />
          </Grid>

          <Grid columns={{ initial: "1", md: "2" }} gap="3">
            <Card size="2">
              <Flex direction="column" gap="2">
                <Heading as="h2" size="3">
                  Welper pipeline
                </Heading>
                <QueueList
                  rows={[
                    { href: "/users?accountType=Welper&signupCompleted=false", label: "Signup not finished", value: snap.users.welpersSignupIncomplete },
                    { href: "/users?accountType=Welper&status=Pending", label: "Pending activation", value: snap.users.welpersPending },
                    { href: "/users?accountType=Welper&backgroundCheckStatus=In+Progress", label: "Background check in progress", value: snap.users.welpersBgInProgress },
                    { href: "/users?accountType=Welper&discoverable=true", label: "Ready for jobs", value: snap.users.welpersDiscoverable },
                  ]}
                />
                <Text size="2">
                  <Link href="/reports/operations/welper-onboarding">Onboarding report →</Link>
                </Text>
              </Flex>
            </Card>

            <Card size="2">
              <Flex direction="column" gap="2">
                <Heading as="h2" size="3">
                  Next payout
                </Heading>
                {payoutQuery.error instanceof Error ? (
                  <AdminErrorCallout message={payoutQuery.error.message} />
                ) : payout ? (
                  <>
                    <Heading size="7" weight="bold" style={{ fontVariantNumeric: "tabular-nums" }}>
                      {formatAdminMoneyCents(payout.eligibleWelperNetCents, "CAD")}
                    </Heading>
                    <Text size="2" color="gray">
                      {payout.eligiblePendingCount.toLocaleString("en-CA")} bookings for{" "}
                      {payout.eligibleWelperCount.toLocaleString("en-CA")} welpers, on Monday {payout.payoutDate}.
                    </Text>
                    <Flex align="center" gap="2">
                      <Badge color={payout.existingBatchStatus ? "blue" : "gray"}>
                        {payout.existingBatchStatus ? `Batch: ${payout.existingBatchStatus}` : "No batch built yet"}
                      </Badge>
                    </Flex>
                    <Text size="2">
                      <Link href="/payouts">Open payouts →</Link>
                    </Text>
                  </>
                ) : (
                  <Text size="2" color="gray">
                    Loading…
                  </Text>
                )}
              </Flex>
            </Card>
          </Grid>

          <Card size="2">
            <Flex direction="column" gap="2">
              <Heading as="h2" size="3">
                Accounts
              </Heading>
              <Grid columns={{ initial: "1", sm: "2", md: "4" }} gap="1">
                <QueueList rows={[{ href: "/users?status=Active", label: "Active", value: snap.users.activeUsers }]} />
                <QueueList rows={[{ href: "/users?status=Pending", label: "Pending", value: snap.users.pendingUsers }]} />
                <QueueList rows={[{ href: "/users?status=Suspended", label: "Suspended", value: snap.users.suspendedUsers }]} />
                <QueueList rows={[{ href: "/users?status=Deactivated", label: "Deactivated", value: snap.users.deactivatedUsers }]} />
              </Grid>
            </Flex>
          </Card>

          <SectionTitle>Welpers by service category</SectionTitle>
          <Card size="2">
            <Flex direction="column" gap="3">
              <Text size="2" color="gray">
                Distinct welpers with at least one active offering in each top-level category.
                Click a category row to see subcategory breakdown. Welpers in multiple categories
                appear in each relevant row.
              </Text>
              <WelpersPerCategoryTable
                rows={snap.welpersPerCategory}
                totalWelpers={snap.users.welpers}
              />
            </Flex>
          </Card>
        </>
      ) : null}

      <SectionTitle>Recent admin actions</SectionTitle>
      <Card size="2">
        <Flex direction="column" gap="3">
          {auditQuery.isLoading ? (
            <Text color="gray">Loading audit…</Text>
          ) : auditQuery.error instanceof Error ? (
            <AdminErrorCallout message={auditQuery.error.message} />
          ) : (
            <AuditTable rows={auditQuery.data?.data ?? []} />
          )}
          <Text size="2">
            <Link href="/audit-logs">View all audit logs →</Link>
          </Text>
        </Flex>
      </Card>
    </Flex>
  );
}
