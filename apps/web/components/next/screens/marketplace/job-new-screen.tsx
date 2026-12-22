"use client";

import { scrollBehavior } from "@/components/next/lib/scroll-behavior";
import { focusPageHeading } from "@/components/next/lib/focus-page-heading";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { normalizePostalCode } from "@/lib/search/area";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useContentCategories, useCategoriesByParent } from "@/lib/hooks/use-content";
import { useServiceQuestions } from "@/lib/hooks/use-bookings";
import { useCreateJobPosting } from "@/lib/hooks/use-job-posting";
import { useCustomerProfile } from "@/lib/hooks/use-profile";
import { useAuthStore } from "@/stores/authStore";
import { QuestionField } from "@/components/next/ui/question-field";
import { useQuestionFieldLabels } from "@/lib/i18n/question-field-labels";
import {
  areRequiredServiceQuestionsAnswered,
  buildBookingAnswersPayload,
  getVisibleServiceQuestions,
  matchesQuestionType,
} from "@/lib/services/service-questions-utils";
import type { ServiceQuestion } from "@/lib/services/booking-service";
import { useBookableAction } from "@/lib/hooks/use-bookable-action";
import { EmailVerificationDialog } from "@/components/next/ui/email-verification-dialog";
import { MIN_BOOKING_DURATION_MINUTES } from "@/lib/booking/booking-pricing";
import { useMarketplaceLabels } from "@/lib/i18n/use-dashboard-labels";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";
import {
  BackLink,
  Btn,
  Callout,
  Chips,
  ErrorState,
  Field,
  FormLine,
  Input,
  Page,
  PageHeader,
  Skeleton,
  TextLink,
} from "@/components/next/ui";
import { CategoryIcon } from "@/components/next/lib/category-icon";
import { DayChips, DurationChips, ExactWhen, StartChips } from "@/components/next/ui/when-picker";
import "./marketplace.css";

/** Same bounds as the API: $5 to $10,000. */
const BUDGET_MIN_CENTS = 500;
const BUDGET_MAX_CENTS = 1_000_000;

type WizardStep = 1 | 2;
type Answers = Record<string, string | number | boolean>;

function parseTimeToMinutes(time: string): number | null {
  const parts = time.split(":");
  if (parts.length !== 2) return null;
  const h = parseInt(parts[0]!, 10);
  const m = parseInt(parts[1]!, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

/** The API requires a description; it is derived from the text answers, as in the classic screen. */
function deriveJobDescription(
  serviceQuestions: ServiceQuestion[] | undefined,
  answers: Answers,
  fallbackTitle: string,
): string {
  if (!serviceQuestions?.length) return fallbackTitle;
  const textParts = serviceQuestions
    .filter((sq) => matchesQuestionType(sq.question.type, "TEXT"))
    .map((sq) => answers[sq.question.id])
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim());
  return textParts.length > 0 ? textParts.join("\n\n") : fallbackTitle;
}

export function JobNewScreen() {
  const router = useRouter();
  const t = useTranslations("next.marketplace");
  const tCommon = useTranslations("next.shell.common");
  const labels = useMarketplaceLabels();
  const questionFieldLabels = useQuestionFieldLabels();
  const categoryDisplayName = useCategoryDisplayName();
  const { user } = useAuthStore();
  const bookable = useBookableAction();
  const createJob = useCreateJobPosting();
  const apiErrorMessage = useApiErrorMessage();

  const [step, setStep] = useState<WizardStep>(1);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const servicesRef = useRef<HTMLFieldSetElement>(null);
  const previousStep = useRef(step);
  useLayoutEffect(() => {
    if (previousStep.current !== step) focusPageHeading(headingRef.current);
    previousStep.current = step;
  }, [step]);
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [answers, setAnswers] = useState<Answers>({});
  const search = useSearchParams();
  const fromQuery = search.get("q")?.trim().slice(0, 200);
  const fromArea = normalizePostalCode(search.get("postalCode"));
  const [confirmedArea, setConfirmedArea] = useState<string | null>(null);
  const [title, setTitle] = useState(fromQuery ?? "");
  const [scheduledDate, setScheduledDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [budget, setBudget] = useState("");
  const [budgetUnit, setBudgetUnit] = useState<"hourly" | "total">("hourly");
  const [submitError, setSubmitError] = useState<string | null>(null);

  const categoriesQuery = useContentCategories(false);
  const parentCategories = (categoriesQuery.data ?? []).filter((c) => c.level === 1);
  const { data: subcategories = [] } = useCategoriesByParent(categoryId || null, !!categoryId);

  // On a phone the services appear below the fold: bring them up once a category is picked.
  const servicesShown = subcategories.length > 0;
  useEffect(() => {
    if (servicesShown) servicesRef.current?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
  }, [categoryId, servicesShown]);

  const { data: serviceQuestions, isLoading: questionsLoading } = useServiceQuestions(
    subcategoryId || undefined,
  );
  const isCustomer = user?.role === "customer";
  const { data: customerProfile, isLoading: profileLoading } = useCustomerProfile(
    user?.id ?? "",
    isCustomer,
  );

  const profileComplete = customerProfile?.profileCompletionStatusLabel === "Complete";

  const durationMinutes = useMemo(() => {
    const start = parseTimeToMinutes(startTime);
    const end = parseTimeToMinutes(endTime);
    if (start == null || end == null || end <= start) return null;
    return end - start;
  }, [startTime, endTime]);

  const timeError =
    startTime && endTime && durationMinutes === null
      ? labels.new.endAfterStart
      : durationMinutes != null && durationMinutes < MIN_BOOKING_DURATION_MINUTES
        ? labels.new.minDuration
        : null;

  const visibleQuestions = useMemo(
    () =>
      serviceQuestions
        ? getVisibleServiceQuestions(serviceQuestions, answers, { hideScheduleDuplicates: true })
        : [],
    [serviceQuestions, answers],
  );

  const allQuestionsAnswered = useMemo(
    () =>
      serviceQuestions
        ? areRequiredServiceQuestionsAnswered(serviceQuestions, answers, {
            scheduledDate,
            startTime,
          })
        : true,
    [serviceQuestions, answers, scheduledDate, startTime],
  );

  const locationAddress = useMemo(() => {
    const addr = customerProfile?.address;
    if (!addr) return "";
    return [addr.streetAddress, addr.city, addr.stateProvince, addr.zipPostalCode]
      .filter(Boolean)
      .join(", ");
  }, [customerProfile]);

  const savedArea = normalizePostalCode(customerProfile?.address?.zipPostalCode);
  const differentArea = !!fromArea && fromArea !== savedArea;
  const areaReady = !differentArea || (!!savedArea && confirmedArea === savedArea);
  const canContinueStep1 = !!categoryId && !!subcategoryId && areaReady;
  const canSubmit =
    areaReady &&
    !!title.trim() &&
    !!scheduledDate &&
    !!startTime &&
    !!endTime &&
    durationMinutes != null &&
    durationMinutes >= MIN_BOOKING_DURATION_MINUTES &&
    !!locationAddress.trim() &&
    profileComplete &&
    allQuestionsAnswered;

  // Optional. Empty means no budget; anything typed has to be a sensible amount.
  const budgetCents = budget.trim() ? Math.round(Number(budget.replace(",", ".")) * 100) : null;
  const budgetError =
    budgetCents != null &&
    (!Number.isFinite(budgetCents) || budgetCents < BUDGET_MIN_CENTS || budgetCents > BUDGET_MAX_CENTS)
      ? t("new.budgetError")
      : null;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit || budgetError || !subcategoryId || durationMinutes == null) return;
    setSubmitError(null);
    try {
      const filteredAnswers = serviceQuestions
        ? buildBookingAnswersPayload(serviceQuestions, answers, { scheduledDate, startTime })
        : {};
      const result = await bookable.run(() =>
        createJob.mutateAsync({
          categoryId,
          subcategoryId,
          answers: filteredAnswers,
          title: title.trim(),
          description: deriveJobDescription(serviceQuestions, answers, title.trim()),
          scheduledDate,
          scheduledStartTime: startTime,
          scheduledEndTime: endTime,
          durationMinutes,
          locationAddress,
          ...(budgetCents != null ? { budgetCents, budgetUnit } : {}),
        }),
      );
      if (result) {
        router.push(`/dashboard/marketplace/${result.id}`);
      }
    } catch (e) {
      setSubmitError(apiErrorMessage(e, "jobPosting", labels.new.submitFailed));
    }
  }, [
    canSubmit,
    budgetError,
    budgetCents,
    budgetUnit,
    subcategoryId,
    durationMinutes,
    serviceQuestions,
    answers,
    scheduledDate,
    startTime,
    bookable,
    createJob,
    categoryId,
    title,
    endTime,
    locationAddress,
    router,
    apiErrorMessage,
    labels.new.submitFailed,
  ]);

  return (
    <Page>
      <BackLink href="/dashboard/marketplace">{t("detail.backCustomer")}</BackLink>
      <PageHeader
        headingRef={headingRef}
        title={labels.new.title}
        subtitle={
          <span aria-live="polite">
            {labels.new.stepOf(step, step === 1 ? labels.new.stepCategory : labels.new.stepDetails)}
          </span>
        }
      />

      {!profileLoading && !profileComplete ? (
        <Callout tone="amber">{labels.new.profileIncomplete}</Callout>
      ) : null}

      {submitError ? (
        <Callout tone="red" role="alert">
          {submitError}
        </Callout>
      ) : null}

      {step === 1 ? (
        <form
          className="nx-card nx-marketplace-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (canContinueStep1) setStep(2);
          }}
        >
          {fromQuery || fromArea ? (
            <div className="nx-marketplace-origin">
              <strong>{t("new.fromSearch")}</strong>
              <span>{[fromQuery, fromArea].filter(Boolean).join(" · ")}</span>
              <span className="nx-muted">{t("new.chooseService")}</span>
            </div>
          ) : null}
          {differentArea && !profileLoading ? (
            <Callout tone="amber" action={<TextLink href="/dashboard/profile">{t("new.changeAddress")}</TextLink>}>
              {t("new.areaMismatch", { area: fromArea })}
              {savedArea ? (
                <label className="nx-marketplace-confirm">
                  <input
                    type="checkbox"
                    checked={areaReady}
                    onChange={(event) => setConfirmedArea(event.target.checked ? savedArea : null)}
                  />
                  {t("new.confirmArea", { area: savedArea })}
                </label>
              ) : null}
            </Callout>
          ) : null}
          {categoriesQuery.isError ? (
            <ErrorState
              message={t("new.categoriesFailed")}
              retryLabel={tCommon("retry")}
              onRetry={() => void categoriesQuery.refetch()}
            />
          ) : null}
          <fieldset className="nx-marketplace-pick">
            <legend className="nx-h2">{labels.new.category}</legend>
            {categoriesQuery.isLoading ? (
              <div className="nx-marketplace-tiles" role="status" aria-label={tCommon("loading")}>
                {Array.from({ length: 8 }, (_, index) => (
                  <Skeleton key={index} height={92} style={{ borderRadius: 14 }} />
                ))}
              </div>
            ) : (
              <div className="nx-marketplace-tiles">
                {parentCategories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="nx-marketplace-tile"
                    aria-pressed={categoryId === c.id}
                    onClick={() => {
                      setCategoryId(c.id);
                      setSubcategoryId("");
                    }}
                  >
                    <span className="nx-marketplace-tile-icon" aria-hidden="true">
                      <CategoryIcon name={c.name} size={22} />
                    </span>
                    <span>{categoryDisplayName(c.name)}</span>
                  </button>
                ))}
              </div>
            )}
          </fieldset>
          {categoryId ? (
            <fieldset ref={servicesRef} className="nx-marketplace-pick nx-marketplace-services">
              <legend className="nx-h2">{labels.new.subcategory}</legend>
              <div className="nx-chips">
                {subcategories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="nx-chip"
                    aria-pressed={subcategoryId === c.id}
                    onClick={() => setSubcategoryId(c.id)}
                  >
                    {categoryDisplayName(c.name)}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="nx-marketplace-form-actions">
            <Btn
              className="nx-marketplace-grow"
              type="submit"
              disabled={!canContinueStep1}
            >
              {labels.new.continue}
            </Btn>
          </div>
        </form>
      ) : (
        <form
          className="nx-card nx-marketplace-form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          <div className="nx-marketplace-form-group">
            <h2 className="nx-h2">{labels.new.aboutJob}</h2>
            <Field label={labels.new.titleLabel} flex="1 1 100%">
              {({ id }) => (
                <Input
                  id={id}
                  type="text"
                  value={title}
                  maxLength={200}
                  onChange={(event) => setTitle(event.target.value)}
                />
              )}
            </Field>
          </div>

          {questionsLoading ? (
            <div role="status" aria-label={t("new.loadingQuestions")} className="nx-marketplace-form-group">
              <Skeleton width="40%" height={20} />
              <Skeleton height={48} />
              <Skeleton height={48} />
            </div>
          ) : null}

          {visibleQuestions.length > 0 ? (
            <div className="nx-marketplace-form-group nx-marketplace-questions">
              <h2 className="nx-h2">{labels.new.serviceQuestions}</h2>
              {visibleQuestions.map((sq) => (
                <QuestionField
                  key={sq.id}
                  sq={sq}
                  labels={questionFieldLabels}
                  value={answers[sq.question.id]}
                  onChange={(val) => setAnswers((prev) => ({ ...prev, [sq.question.id]: val }))}
                />
              ))}
            </div>
          ) : null}
          {!questionsLoading && !serviceQuestions?.length ? (
            <span className="nx-muted">{labels.new.noServiceQuestions}</span>
          ) : null}

          <div className="nx-marketplace-form-group">
            <h2 className="nx-h2">{labels.new.when}</h2>
            <DayChips value={scheduledDate} onChange={setScheduledDate} />
            <StartChips date={scheduledDate} value={startTime} onChange={setStartTime} />
            <DurationChips start={startTime} end={endTime} onChange={setEndTime} />
            <ExactWhen forceOpen={!!timeError}>
            <FormLine>
              <Field label={labels.new.date} flex="1 1 180px">
                {({ id }) => (
                  <Input
                    id={id}
                    type="date"
                    value={scheduledDate}
                    onChange={(event) => setScheduledDate(event.target.value)}
                  />
                )}
              </Field>
              <Field label={labels.new.startTime} flex="1 1 140px">
                {({ id }) => (
                  <Input
                    id={id}
                    type="time"
                    value={startTime}
                    aria-invalid={timeError ? true : undefined}
                    aria-describedby={timeError ? "nx-marketplace-time-error" : undefined}
                    onChange={(event) => setStartTime(event.target.value)}
                  />
                )}
              </Field>
              <Field label={labels.new.endTime} flex="1 1 140px">
                {({ id }) => (
                  <Input
                    id={id}
                    type="time"
                    value={endTime}
                    aria-invalid={timeError ? true : undefined}
                    aria-describedby={timeError ? "nx-marketplace-time-error" : undefined}
                    onChange={(event) => setEndTime(event.target.value)}
                  />
                )}
              </Field>
            </FormLine>
            </ExactWhen>
            {timeError ? (
              <span id="nx-marketplace-time-error" className="nx-error" role="alert">
                {timeError}
              </span>
            ) : null}
          </div>

          <div className="nx-marketplace-form-group">
            <div className="nx-col nx-gap-1">
              <h2 className="nx-h2">{t("new.budgetTitle")}</h2>
              <p className="nx-muted" style={{ margin: 0 }}>
                {t("new.budgetLead")}
              </p>
            </div>
            <FormLine>
              <Field label={t("new.budgetAmount")} flex="0 1 200px" error={budgetError ?? undefined}>
                {(ids) => (
                  <Input
                    id={ids.id}
                    inputMode="decimal"
                    placeholder={t("new.budgetPlaceholder")}
                    aria-describedby={ids.describedBy}
                    aria-invalid={ids.invalid}
                    value={budget}
                    onChange={(event) => setBudget(event.target.value)}
                  />
                )}
              </Field>
            </FormLine>
            <Chips
              label={t("new.budgetUnit")}
              options={[
                { value: "hourly", label: t("new.budgetHourly") },
                { value: "total", label: t("new.budgetTotal") },
              ]}
              value={budgetUnit}
              onChange={setBudgetUnit}
            />
          </div>

          {locationAddress ? (
            <Callout
              tone="gray"
              action={<TextLink href="/dashboard/profile">{t("new.changeAddress")}</TextLink>}
            >
              {labels.new.serviceLocation(locationAddress)}
            </Callout>
          ) : null}

          <div className="nx-marketplace-form-actions">
            <Btn variant="secondary" onClick={() => setStep(1)}>
              {labels.new.back}
            </Btn>
            <Btn
              className="nx-marketplace-grow"
              disabled={!canSubmit}
              type="submit"
              loading={createJob.isPending}
            >
              {createJob.isPending ? labels.new.posting : labels.new.postJob}
            </Btn>
          </div>
        </form>
      )}

      <EmailVerificationDialog
        open={bookable.dialogOpen}
        onOpenChange={bookable.setDialogOpen}
        email={bookable.email}
        pending={bookable.resendPending}
        onResend={bookable.resend}
      />
    </Page>
  );
}
