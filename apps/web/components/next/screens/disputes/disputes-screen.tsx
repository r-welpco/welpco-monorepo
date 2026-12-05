"use client";

import { useState } from "react";
import { format } from "date-fns";
import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  BackLink,
  Card,
  EmptyState,
  ErrorState,
  LinkBtn,
  ListSkeleton,
  Page,
  PageHeader,
  Pager,
} from "@/components/next/ui";
import { useDisputes } from "@/lib/hooks/use-disputes";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { useDisputeCategoryLabel } from "@/lib/i18n/dispute-labels";
import { useDisputeLabels } from "@/lib/i18n/use-dashboard-labels";
import { DisputeStatusPill } from "./dispute-status";
import "./disputes.css";

const PAGE_SIZE = 10;

export function DisputesScreen() {
  const labels = useDisputeLabels();
  const tCommon = useTranslations("next.shell.common");
  const formatCategory = useDisputeCategoryLabel();
  const dateLocale = useDateFnsLocale();
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, error, refetch } = useDisputes({
    page,
    limit: PAGE_SIZE,
  });

  const disputes = data?.data ?? [];
  const totalPages = data?.totalPages ?? 1;
  const total = data?.total ?? 0;

  return (
    <Page maxWidth={900}>
      <BackLink href="/dashboard/bookings">{labels.backToBookings}</BackLink>
      <PageHeader title={labels.title} subtitle={labels.description} />

      {isError ? (
        <ErrorState
          message={error instanceof Error && error.message ? error.message : labels.loadListFailed}
          retryLabel={tCommon("retry")}
          onRetry={() => void refetch()}
        />
      ) : isLoading ? (
        <Card className="nx-card-list">
          <ListSkeleton rows={3} label={tCommon("loading")} />
        </Card>
      ) : disputes.length === 0 ? (
        <Card>
          <EmptyState
            icon={<AlertCircle size={24} />}
            title={labels.emptyTitle}
            action={
              <LinkBtn href="/dashboard/bookings" variant="secondary">
                {labels.viewBookings}
              </LinkBtn>
            }
          >
            {labels.emptyDescription}
          </EmptyState>
        </Card>
      ) : (
        <>
          <Card className="nx-card-list">
            <ul className="nx-disputes-list">
              {disputes.map((dispute) => (
                <li key={dispute.id} className="nx-list-row">
                  <span className="nx-list-row-text">
                    <span className="nx-list-row-title nx-disputes-subject">
                      {dispute.subject}
                    </span>
                    <span className="nx-muted">
                      {formatCategory(dispute.category)} &middot;{" "}
                      {format(new Date(dispute.createdAt), "PPp", { locale: dateLocale })}
                    </span>
                  </span>
                  <span className="nx-disputes-row-actions">
                    <DisputeStatusPill status={dispute.status} />
                    <LinkBtn
                      href={`/dashboard/disputes/${dispute.id}`}
                      variant="secondary"
                      size="sm"
                      aria-label={`${labels.viewReport}: ${dispute.subject}`}
                    >
                      {labels.viewReport}
                    </LinkBtn>
                    <LinkBtn
                      href={`/dashboard/bookings/${dispute.bookingId}`}
                      variant="secondary"
                      size="sm"
                      aria-label={`${labels.openBooking}: ${dispute.subject}`}
                    >
                      {labels.openBooking}
                    </LinkBtn>
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <Pager
            page={page}
            totalPages={totalPages}
            onPage={(next) => setPage(Math.min(Math.max(1, next), totalPages))}
            labels={{
              nav: labels.paginationAria,
              previous: tCommon("previous"),
              next: tCommon("next"),
              status: labels.pageOf(page, totalPages, total),
            }}
          />
        </>
      )}
    </Page>
  );
}
