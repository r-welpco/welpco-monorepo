"use client";

import { browseLocation, browseQuery } from "./browse-location";
import { PastDate } from "@/components/next/ui/past-date";

import { formatClockRange, formatDay } from "@/components/next/lib/clock";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { MapPin, Users2 } from "lucide-react";
import { ConfirmDialog, Dialog } from "@/components/next/ui/dialog";
import { customerHourlyChargeFromWelperRate } from "@welpco/ui/pricing/welper-customer-rate";
import { useAuthStore } from "@/stores/authStore";
import type {
  JobApplication,
  JobApplyBlockReason,
} from "@/lib/services/job-posting.service";
import { isJobOpenForWelperApplications } from "@/lib/marketplace/apply-block-messages";
import {
  useCancelJobPosting,
  useJobApplications,
  useJobPosting,
  useWithdrawJobApplication,
} from "@/lib/hooks/use-job-posting";
import { useMarketplaceLabels } from "@/lib/i18n/use-dashboard-labels";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import {
  Avatar,
  BackLink,
  Badge,
  Btn,
  Callout,
  Columns,
  EmptyState,
  ErrorState,
  KeyValue,
  LinkBtn,
  ListSection,
  ListSkeleton,
  Page,
  Section,
  Skeleton,
} from "@/components/next/ui";
import { ApplyDialog } from "./apply-dialog";
import {
  applicationStatusTone,
  formatBudget,
  formatJobDate,
  formatLocation,
  formatShortDate,
  jobClosedReasonKey,
  jobStatusKey,
  jobStatusTone,
} from "./helpers";
import "./marketplace.css";

export function JobDetailScreen({ jobId }: { jobId: string }) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("next.marketplace");
  const tCommon = useTranslations("next.shell.common");
  const labels = useMarketplaceLabels();
  const categoryDisplayName = useCategoryDisplayName();
  const searchParams = useSearchParams();
  const { user } = useAuthStore();
  const isCustomer = user?.role === "customer";
  const isWelper = user?.role === "welper";

  const { data: job, isLoading, isError } = useJobPosting(jobId);
  const applicationsQuery = useJobApplications(jobId, isCustomer);
  const applications = applicationsQuery.data ?? [];
  const withdrawMutation = useWithdrawJobApplication(jobId);
  const cancelMutation = useCancelJobPosting();

  const [applyOpen, setApplyOpen] = useState(false);
  const [applySent, setApplySent] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [applyBlockedReason, setApplyBlockedReason] = useState<JobApplyBlockReason | null>(null);

  // `?apply=1` (from the list's Apply button) opens the apply flow once the
  // job is known to accept this welper, then drops the param, as in classic.
  const query = isCustomer ? "" : browseQuery(browseLocation(searchParams));
  const wantsApply = searchParams.get("apply") === "1" && Boolean(job?.canApply);
  const [autoOpened, setAutoOpened] = useState(false);
  if (wantsApply && !autoOpened) {
    setAutoOpened(true);
    setApplyOpen(true);
  } else if (!wantsApply && autoOpened) {
    setAutoOpened(false);
  }
  useEffect(() => {
    if (!wantsApply) return;
    router.replace(`/dashboard/marketplace/${jobId}${query}`, { scroll: false });
  }, [wantsApply, jobId, router, query]);

  const backLabel = isCustomer ? t("detail.backCustomer") : t("detail.backWelper");

  if (isLoading) {
    return (
      <Page>
        <div role="status" aria-label={tCommon("loading")} className="nx-col nx-gap-6">
          <Skeleton width={160} height={20} />
          <Skeleton width="60%" height={36} />
          <Columns
            main={
              <Section>
                <Skeleton width="40%" height={22} />
                <Skeleton height={16} />
                <Skeleton width="90%" height={16} />
              </Section>
            }
            side={
              <Section>
                <Skeleton width="50%" height={22} />
                <Skeleton height={16} />
                <Skeleton height={16} />
                <Skeleton height={16} />
              </Section>
            }
          />
        </div>
      </Page>
    );
  }

  if (isError || !job) {
    return (
      <Page>
        <BackLink href={`/dashboard/marketplace${query}`}>{backLabel}</BackLink>
        <ErrorState message={labels.detail.notFound} />
      </Page>
    );
  }

  const myApplication = isWelper
    ? (job.myApplication ?? null)
    : applications.find((a) => a.welperId === user?.id);

  const canCancel =
    isCustomer &&
    !job.bookingId &&
    job.status !== "cancelled" &&
    job.status !== "converted_to_booking" &&
    job.status !== "completed";

  const locationLine = formatLocation(job.locationCity, job.locationRegion);
  const rawServiceLabel = job.subcategoryLabel ?? job.categoryLabel;
  const serviceLabel = rawServiceLabel ? categoryDisplayName(rawServiceLabel) : null;
  const closesAt = formatShortDate(job.expiresAt, locale);
  const budget = formatBudget(job, locale, t);
  const canApplyNow =
    isWelper && isJobOpenForWelperApplications(job.status) && !job.myApplicationId;
  const closedReason = jobClosedReasonKey(job.status);
  const appStatus = myApplication ? labels.detail.applicationStatus(myApplication.status) : null;

  const handleApplyClick = () => {
    if (job.applyBlockReason) {
      setApplyBlockedReason(job.applyBlockReason);
      return;
    }
    setApplySent(false);
    setApplyOpen(true);
  };

  const sendBookingRequestHref = (applicationId: string) =>
    `/dashboard/booking/new?jobId=${encodeURIComponent(jobId)}&applicationId=${encodeURIComponent(applicationId)}`;

  const renderApplication = (app: JobApplication) => {
    const name = app.welperDisplayName ?? labels.detail.welperFallback;
    const role = job.subcategoryLabel
      ? categoryDisplayName(job.subcategoryLabel)
      : labels.card.defaultCategory;
    const rate =
      app.hourlyRateSnapshot != null
        ? labels.applicationReview.hourlyRate(
            customerHourlyChargeFromWelperRate(app.hourlyRateSnapshot),
          )
        : "—";
    const canSend = app.status === "pending" && !job.bookingId;
    const sendDisabled = job.status === "converted_to_booking" || !!job.bookingId;
    return (
      <li key={app.id} className="nx-marketplace-app">
        <Avatar name={name} size={48} />
        <div className="nx-marketplace-app-body">
          <div className="nx-marketplace-job-head">
            <h3 className="nx-h3">{name}</h3>
            {app.welperVerified ? (
              <Badge tone="green">{labels.applicationReview.verified}</Badge>
            ) : null}
            <Badge tone={applicationStatusTone(app.status)}>
              {labels.applicationReview.statusLabel(app.status)}
            </Badge>
          </div>
          <span className="nx-muted">{role}</span>
          <span className="nx-muted">
            {rate}
            {" · "}
            {labels.applicationReview.applied(formatDay(new Date(app.createdAt), locale, { short: true, weekday: false }))}
          </span>
          {app.proposalMessage ? (
            <p className="nx-marketplace-proposal">{app.proposalMessage}</p>
          ) : null}
        </div>
        {canSend ? (
          sendDisabled ? (
            <Btn disabled>{labels.applicationReview.sendBookingRequest}</Btn>
          ) : (
            <LinkBtn href={sendBookingRequestHref(app.id)}>
              {labels.applicationReview.sendBookingRequest}
            </LinkBtn>
          )
        ) : null}
      </li>
    );
  };

  const applicationsCount = applications.length;

  const main = (
    <>
      {isWelper && applySent ? (
        <Callout tone="green" role="status">
          {t("detail.applySent")}
        </Callout>
      ) : null}

      {isWelper && myApplication && appStatus ? (
        <Section
          title={labels.detail.yourApplication}
          right={
            <Badge tone={applicationStatusTone(myApplication.status)}>{appStatus.label}</Badge>
          }
        >
          <span className="nx-muted">{appStatus.helper}</span>
          {withdrawMutation.isError ? (
            <Callout tone="red" role="alert">
              {t("detail.withdrawFailed")}
            </Callout>
          ) : null}
          {myApplication.status === "pending" ? (
            <div className="nx-row">
              <Btn
                variant="danger"
                loading={withdrawMutation.isPending}
                onClick={() => {
                  setApplySent(false);
                  withdrawMutation.mutate(myApplication.id);
                }}
              >
                {labels.detail.withdrawApplication}
              </Btn>
            </div>
          ) : null}
        </Section>
      ) : null}

      {isCustomer ? (
        <ListSection title={t("detail.applicationsCount", { count: applicationsCount })}>
          {applicationsQuery.isLoading ? (
            <ListSkeleton rows={2} label={tCommon("loading")} />
          ) : applicationsQuery.isError ? (
            <div style={{ padding: 20 }}>
              <ErrorState
                message={t("detail.applicationsFailed")}
                retryLabel={tCommon("retry")}
                onRetry={() => void applicationsQuery.refetch()}
              />
            </div>
          ) : applicationsCount === 0 ? (
            <EmptyState icon={<Users2 size={24} />} title={labels.detail.noApplicationsTitle}>
              {labels.detail.noApplicationsDescription}
            </EmptyState>
          ) : (
            <ul className="nx-marketplace-apps">{applications.map(renderApplication)}</ul>
          )}
        </ListSection>
      ) : null}

      {job.description ? (
        <Section title={labels.detail.aboutJob}>
          <p className="nx-marketplace-description">{job.description}</p>
        </Section>
      ) : null}
    </>
  );

  const side = (
    <>
      <Section title={t("detail.detailsTitle")}>
        <KeyValue
          label={labels.detail.date}
          value={formatJobDate(job.scheduledDate, locale) ?? "—"}
        />
        <KeyValue
          label={labels.detail.time}
          value={formatClockRange(job.scheduledStartTime, job.scheduledEndTime, locale) ?? ""}
        />
        <KeyValue
          label={labels.detail.duration}
          value={
            job.durationMinutes ? labels.reviewSummary.formatDuration(job.durationMinutes) : "—"
          }
        />
        {budget ? <KeyValue label={t("detail.budget")} value={budget} /> : null}
        {locationLine ? <KeyValue label={labels.detail.location} value={locationLine} /> : null}
        {isCustomer ? (
          <KeyValue
            label={labels.detail.applications}
            value={String(job.applicationCount ?? applicationsCount)}
          />
        ) : null}
        {isWelper && canApplyNow && closesAt ? (
          <KeyValue label={labels.detail.closes} value={closesAt} />
        ) : null}
        {isCustomer && job.locationAddress ? (
          <span className="nx-muted" style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <MapPin size={16} aria-hidden style={{ flexShrink: 0, marginTop: 3 }} />
            <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
              {labels.detail.serviceAddress(job.locationAddress)}
            </span>
          </span>
        ) : null}
      </Section>

      {canApplyNow ? (
        <div className="nx-col nx-gap-2">
          <Btn block onClick={handleApplyClick}>
            {labels.detail.applyToJob}
          </Btn>
        </div>
      ) : null}

      {isCustomer && job.bookingId ? (
        <LinkBtn block variant="secondary" href={`/dashboard/bookings/${job.bookingId}`}>
          {labels.detail.viewLinkedBooking}
        </LinkBtn>
      ) : null}

      {cancelMutation.isError ? (
        <Callout tone="red" role="alert">
          {t("detail.cancelFailed")}
        </Callout>
      ) : null}
      {canCancel ? (
        <Btn
          block
          variant="danger"
          disabled={cancelMutation.isPending}
          onClick={() => setCancelOpen(true)}
        >
          {labels.detail.cancelJob}
        </Btn>
      ) : null}
    </>
  );

  return (
    <Page>
      <BackLink href={`/dashboard/marketplace${query}`}>{backLabel}</BackLink>
      <div className="nx-marketplace-title">
        <div className="nx-row nx-gap-2">
          {serviceLabel ? <Badge tone="gray">{serviceLabel}</Badge> : null}
          <Badge tone={jobStatusTone(job.status)}>{t(`status.${jobStatusKey(job.status)}`)}</Badge>
        </div>
        <h1 className="nx-h1">{job.title}</h1>
        {jobStatusKey(job.status) === "open" ? <PastDate value={job.scheduledDate} /> : null}
        {closedReason ? (
          <p className="nx-small nx-marketplace-note">{t(`closedReason.${closedReason}`)}</p>
        ) : null}
      </div>

      <Columns main={main} side={side} />

      {applyOpen ? (
        <ApplyDialog
          job={job}
          onClose={() => setApplyOpen(false)}
          onApplied={() => {
            setApplyOpen(false);
            setApplySent(true);
          }}
        />
      ) : null}

      {cancelOpen ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open && !cancelMutation.isPending) setCancelOpen(false);
          }}
          title={t("detail.cancelTitle")}
          description={t("detail.cancelDescription")}
          confirmLabel={labels.detail.cancelJob}
          cancelLabel={t("detail.cancelKeep")}
          variant="danger"
          pending={cancelMutation.isPending}
          onConfirm={async () => {
            try {
              await cancelMutation.mutateAsync(jobId);
            } catch {
              // The error callout next to the button reports the failure.
            } finally {
              setCancelOpen(false);
            }
          }}
        />
      ) : null}

      {applyBlockedReason ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setApplyBlockedReason(null);
          }}
          size="sm"
          title={labels.applyBlocked.title}
          description={labels.applyBlocked.message(applyBlockedReason)}
          footer={
            <>
              <Btn variant="secondary" onClick={() => setApplyBlockedReason(null)}>
                {labels.applyBlocked.close}
              </Btn>
              {applyBlockedReason === "NO_MATCHING_OFFERING" ? (
                <LinkBtn href="/dashboard/profile?tab=offerings">
                  {labels.applyBlocked.manageOfferings}
                </LinkBtn>
              ) : null}
              {applyBlockedReason === "NOT_DISCOVERABLE" ? (
                <LinkBtn href="/dashboard/profile">{labels.applyBlocked.completeProfile}</LinkBtn>
              ) : null}
            </>
          }
        />
      ) : null}
    </Page>
  );
}
