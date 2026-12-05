"use client";

import { useState } from "react";
import { format } from "date-fns";
import { AlertCircle, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  BackLink,
  Card,
  EmptyState,
  ErrorState,
  LinkBtn,
  ListRow,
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
                <li key={dispute.id}>
                  <ListRow
                    href={`/dashboard/disputes/${dispute.id}`}
                    title={<span className="nx-disputes-subject">{dispute.subject}</span>}
                    detail={
                      <>
                        {formatCategory(dispute.category)} &middot;{" "}
                        {format(new Date(dispute.createdAt), "PPp", { locale: dateLocale })}
                      </>
                    }
                    right={
                      <span className="nx-disputes-row-end">
                        <DisputeStatusPill status={dispute.status} />
                        <ChevronRight size={18} aria-hidden />
                      </span>
                    }
                  />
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
