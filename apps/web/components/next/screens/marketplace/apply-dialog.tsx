"use client";

import { PastDate } from "@/components/next/ui/past-date";

import { formatClockRange } from "@/components/next/lib/clock";
import { useId, useState, type FormEvent } from "react";
import { CalendarDays, MapPin } from "lucide-react";
import { useLocale } from "next-intl";

import { Btn, Callout, Textarea } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";
import { useApplyToJob } from "@/lib/hooks/use-job-posting";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";
import { useMarketplaceLabels } from "@/lib/i18n/use-dashboard-labels";
import type { JobPostingDetail } from "@/lib/services/job-posting.service";
import { formatJobDate } from "./helpers";

const PROPOSAL_MIN = 10;
const PROPOSAL_MAX = 2000;

/**
 * Apply to a job in one step: a short reminder of the job, the offering to
 * apply with (when more than one matches) and the proposal. Mount it only
 * while open: each mount starts with an empty proposal.
 */
export function ApplyDialog({
  job,
  onClose,
  onApplied,
}: {
  job: JobPostingDetail;
  onClose: () => void;
  onApplied: () => void;
}) {
  const labels = useMarketplaceLabels();
  const form = labels.applicationForm;
  const locale = useLocale();
  const categoryDisplayName = useCategoryDisplayName();
  const apiErrorMessage = useApiErrorMessage();
  const applyMutation = useApplyToJob(job.id);
  const formId = useId();
  const offeringName = useId();
  const proposalId = useId();

  const offerings = job.matchingOfferings ?? [];
  const [offeringId, setOfferingId] = useState(offerings.length === 1 ? offerings[0]!.id : "");
  const [proposal, setProposal] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = applyMutation.isPending;

  const offering = offerings.find((item) => item.id === offeringId);
  const offeringError = offeringId ? null : form.selectOfferingError;
  const proposalError = proposal.length < PROPOSAL_MIN ? form.proposalMinError : null;

  const rawService = job.subcategoryLabel ?? job.categoryLabel;
  const service = rawService ? categoryDisplayName(rawService) : null;
  const date = formatJobDate(job.scheduledDate, locale);
  const when = [
    date,
    formatClockRange(job.scheduledStartTime, job.scheduledEndTime, locale),
    job.durationMinutes ? labels.reviewSummary.formatDuration(job.durationMinutes) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const where = [job.locationCity, job.locationRegion].filter(Boolean).join(", ");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (offeringError || proposalError || pending) return;
    setError(null);
    try {
      await applyMutation.mutateAsync({ offeringId, proposalMessage: proposal });
      onApplied();
    } catch (err) {
      setError(apiErrorMessage(err, "jobApplication", labels.detail.applyFailed));
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={labels.detail.applyDialogTitle}
      description={
        <>
          <PastDate value={job.scheduledDate} />
          {labels.detail.applyDialogSubmitDescription}
        </>
      }
      busy={pending}
      footer={
        <>
          <Btn variant="secondary" disabled={pending} onClick={onClose}>
            {labels.detail.cancel}
          </Btn>
          <Btn type="submit" form={formId} loading={pending}>
            {labels.detail.submitApplication}
          </Btn>
        </>
      }
    >
      <div className="nx-apply-job">
        <span className="nx-apply-job-title">{job.title}</span>
        {service ? <span className="nx-muted">{service}</span> : null}
        <span className="nx-apply-job-facts">
          <span>
            <CalendarDays size={16} aria-hidden />
            {when}
          </span>
          {where ? (
            <span>
              <MapPin size={16} aria-hidden />
              {where}
            </span>
          ) : null}
        </span>
      </div>

      <form id={formId} className="nx-col nx-gap-4" onSubmit={(event) => void submit(event)} noValidate>
        {error ? (
          <Callout tone="red" role="alert">
            {error}
          </Callout>
        ) : null}

        {offerings.length > 1 ? (
          <fieldset className="nx-field nx-fieldset" disabled={pending}>
            <legend className="nx-label">
              {form.serviceOffering}
              <span className="nx-dialog-required" aria-hidden>
                {" "}
                *
              </span>
            </legend>
            <div className="nx-choices" data-stack>
              {offerings.map((item) => (
                <label key={item.id} className="nx-choice nx-apply-offering">
                  <input
                    type="radio"
                    name={offeringName}
                    value={item.id}
                    checked={offeringId === item.id}
                    onChange={() => setOfferingId(item.id)}
                  />
                  <span className="nx-apply-offering-text">{item.serviceDescription.slice(0, 120)}</span>
                  <span className="nx-apply-offering-rate">{`$${item.hourlyRate}/hr`}</span>
                </label>
              ))}
            </div>
            {tried && offeringError ? (
              <span className="nx-error" role="alert">
                {offeringError}
              </span>
            ) : null}
          </fieldset>
        ) : null}

        {offering ? <Callout tone="green">{form.yourRate(offering.hourlyRate)}</Callout> : null}

        <div className="nx-field">
          <label htmlFor={proposalId} className="nx-label">
            {form.proposalMessage}
            <span className="nx-dialog-required" aria-hidden>
              {" "}
              *
            </span>
          </label>
          <Textarea
            id={proposalId}
            rows={5}
            value={proposal}
            maxLength={PROPOSAL_MAX}
            placeholder={form.proposalPlaceholder}
            disabled={pending}
            aria-required="true"
            aria-invalid={tried && proposalError ? true : undefined}
            aria-describedby={tried && proposalError ? `${proposalId}-error` : undefined}
            onChange={(event) => setProposal(event.target.value)}
          />
          {tried && proposalError ? (
            <span id={`${proposalId}-error`} className="nx-error" role="alert">
              {proposalError}
            </span>
          ) : null}
        </div>
      </form>
    </Dialog>
  );
}
