"use client";

import { Fragment, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Box } from "@welpco/ui/box";
import { Button } from "@welpco/ui/button";
import { Flex } from "@welpco/ui/flex";
import { Separator } from "@welpco/ui/separator";
import { Text } from "@welpco/ui/text";
import { SEMANTIC_COLOR } from "@welpco/ui/tokens";
import { JobApplicationForm } from "@welpco/ui/platform";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { JobPostingReviewSummary } from "@/components/features/marketplace/job-posting-review-summary";
import { useApplyToJob } from "@/lib/hooks/use-job-posting";
import type { JobPostingDetail } from "@/lib/services/job-posting.service";
import { useMarketplaceLabels } from "@/lib/i18n/use-dashboard-labels";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";

const FORM_ID = "nx-marketplace-apply-form";

function ApplyStepper({
  activeIndex,
  steps,
}: {
  activeIndex: number;
  steps: readonly { key: string; label: string }[];
}) {
  const primary = SEMANTIC_COLOR.primary;
  return (
    <Flex align="center" gap="2" aria-hidden>
      {steps.map((step, i) => {
        const isActive = i === activeIndex;
        const isDone = i < activeIndex;
        const accent = isActive || isDone;
        return (
          <Fragment key={step.key}>
            <Flex
              align="center"
              gap="2"
              px="3"
              py="1"
              style={{
                borderRadius: "9999px",
                backgroundColor: accent ? `var(--${primary}-3)` : "var(--gray-3)",
                border: accent ? `1px solid var(--${primary}-6)` : "1px solid var(--gray-5)",
                color: accent ? `var(--${primary}-11)` : "var(--gray-11)",
              }}
            >
              {isDone ? (
                <Check size={14} aria-hidden />
              ) : (
                <Text size="1" weight="bold">
                  {i + 1}
                </Text>
              )}
              <Text size="2" weight={isActive ? "bold" : "medium"}>
                {step.label}
              </Text>
            </Flex>
            {i < steps.length - 1 ? (
              <Box style={{ flex: 1, height: "1px", backgroundColor: "var(--gray-5)" }} />
            ) : null}
          </Fragment>
        );
      })}
    </Flex>
  );
}

/**
 * The two-step apply flow (review the job, then offering + proposal). Mount it
 * only while open: each mount starts again at the review step.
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
  const apiErrorMessage = useApiErrorMessage();
  const applyMutation = useApplyToJob(job.id);
  const [step, setStep] = useState<"review" | "submit">("review");
  const [error, setError] = useState<string | null>(null);

  const steps = useMemo(
    () => [
      { key: "review", label: labels.detail.applyStepReview },
      { key: "submit", label: labels.detail.applyStepSubmit },
    ],
    [labels.detail.applyStepReview, labels.detail.applyStepSubmit],
  );

  const formLabels = useMemo(
    () => ({
      title: labels.applicationForm.title,
      subtitle: labels.applicationForm.subtitle,
      serviceOffering: labels.applicationForm.serviceOffering,
      selectOffering: labels.applicationForm.selectOffering,
      selectOfferingError: labels.applicationForm.selectOfferingError,
      yourRate: labels.applicationForm.yourRate,
      proposalMessage: labels.applicationForm.proposalMessage,
      proposalPlaceholder: labels.applicationForm.proposalPlaceholder,
      proposalMinError: labels.applicationForm.proposalMinError,
      submitting: labels.applicationForm.submitting,
      submit: labels.applicationForm.submit,
    }),
    [labels.applicationForm],
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        closeButtonLabel={labels.detail.cancel}
        title={labels.detail.applyDialogTitle}
        description={
          step === "review"
            ? labels.detail.applyDialogReviewDescription
            : labels.detail.applyDialogSubmitDescription
        }
      >
        <ApplyStepper activeIndex={step === "review" ? 0 : 1} steps={steps} />

        <Box pr="2" style={{ maxHeight: "56vh", overflowY: "auto" }}>
          {step === "review" ? (
            <JobPostingReviewSummary
              embedded
              title={job.title}
              description={job.description}
              categoryLabel={job.categoryLabel}
              subcategoryLabel={job.subcategoryLabel}
              scheduledDate={job.scheduledDate}
              scheduledStartTime={job.scheduledStartTime}
              scheduledEndTime={job.scheduledEndTime}
              durationMinutes={job.durationMinutes}
              locationCity={job.locationCity}
              locationRegion={job.locationRegion}
              answers={job.answers ?? {}}
              serviceQuestionCategoryId={job.serviceQuestionCategoryId}
            />
          ) : (
            <JobApplicationForm
              embedded
              formId={FORM_ID}
              hideSubmit
              labels={formLabels}
              matchingOfferings={job.matchingOfferings ?? []}
              loading={applyMutation.isPending}
              error={error ?? undefined}
              onSubmit={async (values: { offeringId: string; proposalMessage: string }) => {
                setError(null);
                try {
                  await applyMutation.mutateAsync(values);
                  onApplied();
                } catch (e) {
                  setError(apiErrorMessage(e, "jobApplication", labels.detail.applyFailed));
                }
              }}
            />
          )}
        </Box>

        <Separator size="4" />

        {step === "review" ? (
          <Flex justify="between" align="center" gap="3">
            <Button variant="soft" color="gray" onClick={onClose}>
              {labels.detail.cancel}
            </Button>
            <Button color={SEMANTIC_COLOR.primary} onClick={() => setStep("submit")}>
              {labels.detail.continueToProposal}
              <ArrowRight size={16} aria-hidden />
            </Button>
          </Flex>
        ) : (
          <Flex justify="between" align="center" gap="3">
            <Button variant="ghost" color="gray" onClick={() => setStep("review")}>
              <ArrowLeft size={16} aria-hidden />
              {labels.new.back}
            </Button>
            <Button
              type="submit"
              form={FORM_ID}
              color={SEMANTIC_COLOR.primary}
              loading={applyMutation.isPending}
            >
              {labels.detail.submitApplication}
            </Button>
          </Flex>
        )}
      </DialogContent>
    </Dialog>
  );
}
