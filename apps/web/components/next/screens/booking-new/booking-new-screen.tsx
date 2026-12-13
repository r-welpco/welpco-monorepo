"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  computeOneHourHoldSubtotal,
  computeSubtotalFromMinutes,
  MAX_BOOKING_DURATION_MINUTES,
  MIN_BOOKING_DURATION_MINUTES,
} from "@welpco/domain";
import {
  Avatar,
  BackLink,
  Btn,
  Callout,
  Columns,
  Divider,
  Field,
  FormLine,
  Input,
  KeyValue,
  LinkBtn,
  Page,
  PageHeader,
  Section,
  Skeleton,
  StepDot,
  Textarea,
} from "@/components/next/ui";
import { formatClockRange, formatDay, parseDay } from "@/components/next/lib/clock";
import { Select } from "@/components/next/ui/select";
import { EmailVerificationDialog } from "@/components/next/ui/email-verification-dialog";
import { QuestionField } from "@/components/next/ui/question-field";
import { WeekTable } from "@/components/next/ui/week";
import { DayChips, DurationChips, ExactWhen, StartChips } from "@/components/next/ui/when-picker";
import { ApiClientError } from "@/lib/api/client";
import { publicWelperDisplayName } from "@/lib/display-name";
import { useBookableAction } from "@/lib/hooks/use-bookable-action";
import { useBookingPromo } from "@/lib/hooks/use-booking-promo";
import { useBookingGate } from "@/components/next/lib/use-booking-gate";
import { useCreateBooking, useServiceQuestions } from "@/lib/hooks/use-bookings";
import { useBookingHandoff } from "@/lib/hooks/use-job-posting";
import { usePublicWelperProfile } from "@/lib/hooks/use-service-discovery";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { useQuestionFieldLabels } from "@/lib/i18n/question-field-labels";
import {
  useBookingNewLabels,
  useMarketplaceLabels,
  useWelperAvailabilityDisplayLabels,
} from "@/lib/i18n/use-dashboard-labels";
import {
  areRequiredServiceQuestionsAnswered,
  buildBookingAnswersPayload,
  getVisibleServiceQuestions,
} from "@/lib/services/service-questions-utils";
import { formatOfferingCategoryLabel } from "@/lib/utils/category-utils";
import { useAuthStore } from "@/stores/authStore";
import { BookingConfirmation, type BookingConfirmationData } from "./booking-confirmation";
import { useBookingReadiness } from "./booking-readiness";
import { PromoSection } from "./promo-section";
import { NO_REPEAT, RepeatSection, earliestRepeatEnd, repeatPayload, type RepeatValue } from "./repeat-section";
import { useCreateBookingSeries } from "@/lib/hooks/use-booking-series";
import "./booking-new.css";

const NOTES_MAX_LENGTH = 2000;

// ─── Helpers (same as the classic screen) ────────────────────────────────

function parseTimeToMinutes(time: string): number | null {
  const parts = time.split(":");
  if (parts.length !== 2) return null;
  const h = parseInt(parts[0]!, 10);
  const m = parseInt(parts[1]!, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function formatCurrency(amount: number, locale: string): string {
  return new Intl.NumberFormat(locale === "fr" ? "fr-CA" : "en-CA", {
    style: "currency",
    currency: "CAD",
  }).format(amount);
}

function Required() {
  return (
    <span className="nx-bn-req" aria-hidden="true">
      *
    </span>
  );
}

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="nx-card nx-card-pad" style={{ gap: 16 }}>
      <div className="nx-bn-step-head">
        <StepDot n={n} />
        <h2 className="nx-h2">{title}</h2>
      </div>
      {children}
    </section>
  );
}

/** Text button that shows or hides the block it controls. */
function DisclosureButton({
  open,
  controls,
  onToggle,
  children,
}: {
  open: boolean;
  controls: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="nx-link nx-bn-toggle"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
    >
      <span>{children}</span>
      <svg
        className="nx-bn-toggle-icon"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M4 6l4 4 4-4"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

// ─── Screen ──────────────────────────────────────────────────────────────

export interface BookingNewScreenProps {
  welperId?: string;
  offeringId?: string;
  jobId?: string;
  applicationId?: string;
}

export function BookingNewScreen({
  welperId: welperIdProp,
  offeringId: offeringIdProp,
  jobId,
  applicationId,
}: BookingNewScreenProps) {
  const t = useTranslations("next.bookingNew");
  const marketplaceLabels = useMarketplaceLabels();
  const bookingLabels = useBookingNewLabels();
  const questionFieldLabels = useQuestionFieldLabels();
  const availabilityLabels = useWelperAvailabilityDisplayLabels();
  const categoryDisplayName = useCategoryDisplayName();
  const locale = useLocale();
  const tPromo = useTranslations("dashboard.promo");
  const { user } = useAuthStore();
  const { data: handoff, isLoading: handoffLoading } = useBookingHandoff(jobId, applicationId);
  const welperId = welperIdProp ?? handoff?.welperId;
  const offeringId = offeringIdProp ?? handoff?.offeringId;
  const isMarketplaceHandoff = !!(jobId && applicationId);

  // ── Form state ───────────────────────────────────────────────────────
  const [selectedOfferingId, setSelectedOfferingId] = useState(offeringId ?? "");
  const [scheduledDate, setScheduledDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [notes, setNotes] = useState("");
  const [repeat, setRepeat] = useState<RepeatValue>(NO_REPEAT);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string | number | boolean>>({});
  const [selectedQuestionCategoryId, setSelectedQuestionCategoryId] = useState("");
  // Set once the request went through; the form is then replaced by the confirmation.
  const [confirmation, setConfirmation] = useState<BookingConfirmationData | null>(null);
  // Guards against a second submit while one is in flight or already done.
  const submitLockRef = useRef(false);
  // Side summary disclosures.
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [promoOpen, setPromoOpen] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);

  // ── Queries & mutations ──────────────────────────────────────────────
  const {
    data: profile,
    isPending: profilePending,
    isError: profileError,
  } = usePublicWelperProfile(welperId);

  const profileLoading = profilePending && !profile;

  const createBooking = useCreateBooking();
  const createSeries = useCreateBookingSeries();
  const creating = createBooking.isPending || createSeries.isPending;
  const bookable = useBookableAction();
  const bookingGate = useBookingGate({ enabled: user?.role === "customer" });

  // The address and card this request will use, shown in the summary. The
  // submit is only disabled once we know one of them is missing; while still
  // checking, nothing is blocked.
  const readiness = useBookingReadiness({
    enabled: user?.role === "customer",
    disabled: creating,
  });

  // ── Derived values ───────────────────────────────────────────────────
  const displayName = useMemo(() => publicWelperDisplayName(profile), [profile]);

  const selectedOffering = useMemo(() => {
    if (!profile?.serviceOfferings) return null;
    const id = selectedOfferingId || offeringId;
    if (!id) return null;
    return profile.serviceOfferings.find((o) => o.id === id) ?? null;
  }, [profile, selectedOfferingId, offeringId]);

  useEffect(() => {
    if (offeringId || selectedOfferingId || !profile?.serviceOfferings) return;
    if (profile.serviceOfferings.length === 1) {
      // eslint-disable-next-line -- state sync ported unchanged from the classic booking form
      setSelectedOfferingId(profile.serviceOfferings[0]!.id);
    }
  }, [offeringId, profile?.serviceOfferings, selectedOfferingId]);

  useEffect(() => {
    if (!handoff) return;
    // eslint-disable-next-line -- state sync ported unchanged from the classic booking form
    setScheduledDate(handoff.scheduledDate);
    setStartTime(handoff.scheduledStartTime);
    setEndTime(handoff.scheduledEndTime);
    setAnswers(handoff.answers ?? {});
    setSelectedQuestionCategoryId(handoff.serviceQuestionCategoryId);
    if (handoff.offeringId) {
      setSelectedOfferingId(handoff.offeringId);
    }
    if (handoff.notes) {
      setNotes(handoff.notes);
    }
  }, [handoff]);

  const questionCategoryOptions = useMemo(() => {
    if (!selectedOffering) return [];
    const options =
      selectedOffering.subcategories && selectedOffering.subcategories.length > 0
        ? selectedOffering.subcategories
        : [{ id: selectedOffering.serviceCategoryId, name: selectedOffering.categoryName }];
    return options.map((option) => ({
      ...option,
      name: categoryDisplayName(option.name),
    }));
  }, [selectedOffering, categoryDisplayName]);

  const offeringSubcategoryCount = selectedOffering?.subcategories?.length ?? 0;
  const showServiceTypeField = offeringSubcategoryCount > 0;
  const serviceTypeIsReadOnly = offeringSubcategoryCount === 1;

  useEffect(() => {
    if (isMarketplaceHandoff) return;
    if (!selectedOffering) {
      // eslint-disable-next-line -- state sync ported unchanged from the classic booking form
      setSelectedQuestionCategoryId((prev) => (prev === "" ? prev : ""));
      return;
    }

    const validIds = new Set(questionCategoryOptions.map((option) => option.id));
    if (selectedQuestionCategoryId && validIds.has(selectedQuestionCategoryId)) return;

    const nextCategoryId =
      questionCategoryOptions.length === 1 ? questionCategoryOptions[0]!.id : "";

    if (nextCategoryId !== selectedQuestionCategoryId) {
      setSelectedQuestionCategoryId(nextCategoryId);
      setAnswers({});
    }
  }, [
    isMarketplaceHandoff,
    questionCategoryOptions,
    selectedOffering,
    selectedQuestionCategoryId,
  ]);

  const serviceCategoryId =
    isMarketplaceHandoff && handoff?.serviceQuestionCategoryId
      ? handoff.serviceQuestionCategoryId
      : selectedQuestionCategoryId || undefined;
  const {
    data: serviceQuestions,
    isLoading: serviceQuestionsLoading,
    isError: serviceQuestionsError,
    refetch: refetchServiceQuestions,
  } = useServiceQuestions(serviceCategoryId);

  useEffect(() => {
    if (!isMarketplaceHandoff || !handoff || !serviceQuestions?.length) return;
    // eslint-disable-next-line -- state sync ported unchanged from the classic booking form
    setAnswers((prev) => {
      const next = { ...prev };
      for (const sq of serviceQuestions) {
        const val = handoff.answers[sq.question.id] ?? handoff.answers[sq.questionId];
        if (val !== undefined) {
          next[sq.question.id] = val;
        }
      }
      return next;
    });
  }, [handoff, isMarketplaceHandoff, serviceQuestions]);

  const displayQuestions = useMemo(() => {
    if (!serviceQuestions) return [];
    return getVisibleServiceQuestions(serviceQuestions, answers, {
      hideScheduleDuplicates: true,
    });
  }, [serviceQuestions, answers]);

  const questionsReady =
    !serviceCategoryId ||
    (!serviceQuestionsLoading && !serviceQuestionsError && !!serviceQuestions);

  const requiredQuestionsAnswered = useMemo(() => {
    if (!serviceQuestions || serviceQuestionsLoading || serviceQuestionsError) {
      return false;
    }
    return areRequiredServiceQuestionsAnswered(serviceQuestions, answers, {
      scheduledDate,
      startTime,
    });
  }, [
    serviceQuestions,
    serviceQuestionsLoading,
    serviceQuestionsError,
    answers,
    scheduledDate,
    startTime,
  ]);

  // Booking duration is bounded by the BFF DTO at [60, 720] minutes (1h–12h).
  const durationMinutes = useMemo(() => {
    if (!startTime || !endTime) return null;
    const startMin = parseTimeToMinutes(startTime);
    const endMin = parseTimeToMinutes(endTime);
    if (startMin === null || endMin === null) return null;
    const diff = endMin - startMin;
    return diff > 0 ? diff : null;
  }, [startTime, endTime]);

  const durationOutOfBounds = useMemo(() => {
    if (durationMinutes === null) return null;
    if (durationMinutes < MIN_BOOKING_DURATION_MINUTES) return "short";
    if (durationMinutes > MAX_BOOKING_DURATION_MINUTES) return "long";
    return null;
  }, [durationMinutes]);
  const promo = useBookingPromo(selectedOffering?.id, durationMinutes ?? undefined);

  const oneHourHoldSubtotal = useMemo(() => {
    if (!selectedOffering) return null;
    return computeOneHourHoldSubtotal(selectedOffering.hourlyRate);
  }, [selectedOffering]);

  const estimatedJobSubtotal = useMemo(() => {
    if (!durationMinutes || !selectedOffering) return null;
    return computeSubtotalFromMinutes(selectedOffering.hourlyRate, durationMinutes);
  }, [durationMinutes, selectedOffering]);

  const canSubmit =
    !!welperId &&
    promo.canSubmit &&
    !!selectedOffering &&
    !!serviceCategoryId &&
    !!scheduledDate &&
    !!startTime &&
    !!endTime &&
    durationMinutes !== null &&
    durationMinutes >= MIN_BOOKING_DURATION_MINUTES &&
    durationMinutes <= MAX_BOOKING_DURATION_MINUTES &&
    requiredQuestionsAnswered &&
    questionsReady;

  // ── Handlers ─────────────────────────────────────────────────────────
  const repeatMinEnd = earliestRepeatEnd(scheduledDate, repeat.every);
  const repeatError =
    !isMarketplaceHandoff && repeat.every !== "none" && repeat.ends === "date"
      ? !repeat.endDate
        ? t("repeat.endDateMissing")
        : repeatMinEnd && repeat.endDate < repeatMinEnd
          ? t("repeat.endDateTooSoon")
          : null
      : null;
  const repeatSummary =
    repeat.every === "none"
      ? null
      : [
          repeat.every === "2" ? t("repeat.biweekly") : t("repeat.weekly"),
          repeat.ends === "open"
            ? t("repeat.endsOpen")
            : repeat.ends === "date"
              ? t("repeat.summaryUntil", {
                  date: repeat.endDate
                    ? new Date(`${repeat.endDate}T00:00:00`).toLocaleDateString(locale, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                    : "",
                })
              : t("repeat.endsAfter", { count: Number(repeat.ends) }),
        ].join(" · ");

  const handleSubmit = useCallback(async () => {
    if (!canSubmit || !welperId || !selectedOffering) return;
    if (repeatError) return;
    setSubmitError(null);

    const submitBooking = async () => {
      if (submitLockRef.current) return;
      submitLockRef.current = true;
      try {
        const filteredAnswers =
          serviceQuestions && scheduledDate && startTime
            ? buildBookingAnswersPayload(serviceQuestions, answers, {
                scheduledDate,
                startTime,
              })
            : {};

        const repeating = isMarketplaceHandoff ? null : repeatPayload(repeat);
        const send = (params: Parameters<typeof createBooking.mutateAsync>[0]) =>
          repeating
            ? createSeries.mutateAsync({ ...params, ...repeating }).then((created) => created.booking)
            : createBooking.mutateAsync(params);
        const result = await bookable.run(() =>
          send({
            welperId,
            offeringId: selectedOffering.id,
            serviceQuestionCategoryId: serviceCategoryId,
            answers: filteredAnswers,
            scheduledDate,
            scheduledStartTime: startTime,
            scheduledEndTime: endTime,
            durationMinutes: durationMinutes ?? undefined,
            ...(promo.active
              ? { promoCode: promo.active.code, promoRevision: promo.active.revision }
              : {}),
            notes: notes.trim() || undefined,
            timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
            timezoneName: Intl.DateTimeFormat().resolvedOptions().timeZone,
            ...(jobId && applicationId
              ? { jobPostingId: jobId, jobApplicationId: applicationId }
              : {}),
          }),
        );
        if (result) {
          // Stay locked: a request that went through can never be sent twice.
          const estimated = promo.active?.estimated
            ? promo.active.estimated.subtotalCents / 100
            : estimatedJobSubtotal;
          setConfirmation({
            bookingId: result.id,
            welperName: displayName,
            service: formatOfferingCategoryLabel(selectedOffering, categoryDisplayName),
            scheduledDate,
            startTime,
            endTime,
            durationMinutes,
            estimatedTotal: estimated !== null ? formatCurrency(estimated, locale) : null,
            address: readiness.addressLine,
            repeat: repeating ? repeatSummary : null,
          });
          return;
        }
        submitLockRef.current = false;
      } catch (e) {
        submitLockRef.current = false;
        if (e instanceof ApiClientError && e.code?.startsWith("PROMO_")) {
          promo.reject(e);
          setSubmitError(
            tPromo.has(`errors.${e.code}`)
              ? tPromo(`errors.${e.code}`)
              : tPromo("errors.PROMO_INVALID"),
          );
          return;
        }
        if (e instanceof ApiClientError && e.code === "PAYMENT_METHOD_REQUIRED") {
          // No card at all (or no address): the shared gate walks through it.
          // Cards saved but none is the default: let the customer pick one.
          if (bookingGate.gaps.length === 0 && readiness.hasSavedCards) {
            readiness.openCard();
          } else {
            bookingGate.openNextGap();
          }
          return;
        }
        setSubmitError(e instanceof Error ? e.message : bookingLabels.createFailed);
      }
    };

    if (user?.role === "customer") {
      bookingGate.ensureBookingReady(() => {
        void submitBooking();
      });
      return;
    }

    await submitBooking();
  }, [
    canSubmit,
    promo,
    tPromo,
    bookingLabels,
    welperId,
    selectedOffering,
    serviceCategoryId,
    scheduledDate,
    startTime,
    endTime,
    durationMinutes,
    notes,
    answers,
    serviceQuestions,
    jobId,
    applicationId,
    createBooking,
    createSeries,
    repeat,
    repeatError,
    repeatSummary,
    isMarketplaceHandoff,
    bookable,
    displayName,
    categoryDisplayName,
    estimatedJobSubtotal,
    locale,
    user?.role,
    bookingGate,
    readiness,
  ]);

  // ── Page chrome ──────────────────────────────────────────────────────
  const backLink =
    isMarketplaceHandoff && jobId ? (
      <BackLink href={`/dashboard/marketplace/${encodeURIComponent(jobId)}`}>
        {t("backToJob")}
      </BackLink>
    ) : (
      <BackLink href="/dashboard/search">{bookingLabels.backToSearch}</BackLink>
    );

  // ── Early returns ────────────────────────────────────────────────────

  // Request sent: same route, the form is gone so it cannot be submitted again.
  if (confirmation) {
    return <BookingConfirmation data={confirmation} />;
  }

  // No welper selected
  if (!welperId) {
    if (isMarketplaceHandoff && handoffLoading) {
      return (
        <Page>
          {backLink}
          <PageHeader title={bookingLabels.title} />
          <p className="nx-muted" role="status" style={{ margin: 0 }}>
            {t("loadingHandoff")}
          </p>
        </Page>
      );
    }
    return (
      <Page>
        {backLink}
        <PageHeader title={bookingLabels.title} />
        <Section>
          <p className="nx-muted" style={{ margin: 0 }}>
            {t("noWelper")}
          </p>
          <div>
            <LinkBtn href="/dashboard/search" variant="tint">
              {t("browseWelpers")}
            </LinkBtn>
          </div>
        </Section>
      </Page>
    );
  }

  // Loading profile
  if (profileLoading) {
    return (
      <Page>
        {backLink}
        <PageHeader title={bookingLabels.title} />
        <div role="status" aria-busy="true" aria-label={t("loadingHandoff")}>
          <Columns
            main={
              <>
                <Section gap={16}>
                  <Skeleton width="40%" height={24} />
                  <Skeleton height={48} />
                </Section>
                <Section gap={16}>
                  <Skeleton width="40%" height={24} />
                  <Skeleton height={48} />
                  <Skeleton height={48} />
                </Section>
              </>
            }
            side={
              <Section gap={16}>
                <div className="nx-bn-welper">
                  <Skeleton width={48} height={48} style={{ borderRadius: 999 }} />
                  <div className="nx-bn-welper-text" style={{ flex: 1 }}>
                    <Skeleton width="60%" height={18} />
                    <Skeleton width="40%" height={14} />
                  </div>
                </div>
                <Skeleton height={20} />
                <Skeleton height={20} />
                <Skeleton height={48} />
              </Section>
            }
          />
        </div>
      </Page>
    );
  }

  // Error loading profile
  if (profileError || !profile) {
    return (
      <Page>
        {backLink}
        <PageHeader title={bookingLabels.title} />
        <Callout tone="red" role="alert">
          {bookingLabels.profileLoadFailed}
        </Callout>
        <div>
          <LinkBtn href="/dashboard/search" variant="tint">
            {bookingLabels.backToSearch}
          </LinkBtn>
        </div>
      </Page>
    );
  }

  // ── Main render ──────────────────────────────────────────────────────

  const today = new Date().toISOString().split("T")[0];

  const submitLabel =
    oneHourHoldSubtotal !== null ? bookingLabels.submitRequest : bookingLabels.submitContinue;

  const rate = (amount: number) => t("perHour", { amount: formatCurrency(amount, locale) });

  const timeOrderInvalid = !!startTime && !!endTime && durationMinutes === null;
  const timeError = timeOrderInvalid
    ? bookingLabels.endAfterStart
    : durationOutOfBounds === "short"
      ? bookingLabels.minDuration
      : durationOutOfBounds === "long"
        ? bookingLabels.maxDuration
        : null;
  const serviceType = showServiceTypeField
    ? questionCategoryOptions.find((option) => option.id === selectedQuestionCategoryId)?.name
    : null;
  const day = parseDay(scheduledDate);
  const selectedTime = !timeError && day && startTime && endTime
    ? [formatDay(day, locale, { short: true }), formatClockRange(startTime, endTime, locale)].join(" · ")
    : null;
  const timeDescribedBy = timeError ? "booking-time-error" : "booking-time-hint";

  const showQuestionsBody =
    !!serviceCategoryId &&
    (serviceQuestionsLoading || serviceQuestionsError || displayQuestions.length > 0);

  const main = (
    <>
      {/* 1 — Service */}
      <Step n={1} title={bookingLabels.serviceLabel}>
        <FormLine>
          {offeringId && selectedOffering ? (
            <div className="nx-field">
              <span id="booking-service-label" className="nx-label">
                {bookingLabels.serviceLabel}
              </span>
              <div className="nx-bn-readonly" role="group" aria-labelledby="booking-service-label">
                <span className="nx-strong">
                  {formatOfferingCategoryLabel(selectedOffering, categoryDisplayName)}
                </span>
                <span>{rate(selectedOffering.hourlyRate)}</span>
              </div>
            </div>
          ) : (
            <Field
              htmlFor="booking-service"
              label={
                <>
                  {bookingLabels.serviceLabel}
                  <Required />
                </>
              }
            >
              {({ id }) => (
                <Select
                  id={id}
                  required
                  value={selectedOfferingId}
                  onChange={(next) => {
                    setSelectedOfferingId(next);
                    setSelectedQuestionCategoryId("");
                    setAnswers({});
                    setSubmitError(null);
                  }}
                >
                  <option value="" disabled>
                    {bookingLabels.selectService}
                  </option>
                  {profile.serviceOfferings.map((o) => (
                    <option key={o.id} value={o.id}>
                      {formatOfferingCategoryLabel(o, categoryDisplayName)}
                      {" — "}
                      {rate(o.hourlyRate)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}

          {selectedOffering && showServiceTypeField ? (
            serviceTypeIsReadOnly ? (
              <div className="nx-field">
                <span id="booking-service-type-label" className="nx-label">
                  {bookingLabels.serviceTypeLabel}
                </span>
                <div
                  className="nx-bn-readonly"
                  role="group"
                  aria-labelledby="booking-service-type-label"
                >
                  <span>{questionCategoryOptions[0]!.name}</span>
                </div>
              </div>
            ) : (
              <Field
                htmlFor="booking-service-type"
                label={
                  <>
                    {bookingLabels.serviceTypeLabel}
                    <Required />
                  </>
                }
              >
                {({ id }) => (
                  <Select
                    id={id}
                    required
                    value={selectedQuestionCategoryId}
                    onChange={(next) => {
                      setSelectedQuestionCategoryId(next);
                      setAnswers({});
                      setSubmitError(null);
                    }}
                  >
                    <option value="" disabled>
                      {bookingLabels.selectServiceType}
                    </option>
                    {questionCategoryOptions.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )
          ) : null}
        </FormLine>
        <span className="nx-small">{t("requiredNote")}</span>
      </Step>

      {/* 2 — Service questions */}
      <Step n={2} title={bookingLabels.serviceQuestionsTitle}>
        {!selectedOffering ? (
          <Callout tone="gray">{bookingLabels.chooseServiceFirst}</Callout>
        ) : !serviceCategoryId ? (
          <Callout tone="gray">{bookingLabels.chooseServiceType}</Callout>
        ) : !showQuestionsBody ? (
          <p className="nx-muted" style={{ margin: 0 }}>
            {t("noQuestions")}
          </p>
        ) : (
          <>
            {serviceQuestionsLoading ? (
              <div role="status" aria-busy="true" className="nx-col nx-gap-3">
                <Skeleton height={48} />
                <Skeleton height={48} />
              </div>
            ) : null}
            {serviceQuestionsError ? (
              <Callout
                tone="red"
                role="alert"
                action={
                  <Btn
                    variant="secondary"
                    size="sm"
                    onClick={() => void refetchServiceQuestions()}
                  >
                    {bookingLabels.retry}
                  </Btn>
                }
              >
                {bookingLabels.questionsLoadFailed}
              </Callout>
            ) : null}
            {!serviceQuestionsLoading && !serviceQuestionsError ? (
              <div className="nx-bn-questions">
                {displayQuestions.map((sq) => (
                  <QuestionField
                    key={sq.id}
                    sq={sq}
                    labels={questionFieldLabels}
                    value={answers[sq.question.id]}
                    onChange={(val) =>
                      setAnswers((prev) => ({ ...prev, [sq.question.id]: val }))
                    }
                  />
                ))}
              </div>
            ) : null}
          </>
        )}
      </Step>

      {/* 3 — When */}
      <Step n={3} title={bookingLabels.whenTitle}>
        {profile.weeklyAvailability ? (
          <div className="nx-bn-availability">
            <WeekTable
              availability={profile.weeklyAvailability}
              labels={availabilityLabels}
              locale={locale}
            />
          </div>
        ) : null}
        <DayChips
          value={scheduledDate}
          schedule={profile.weeklyAvailability?.schedule}
          onChange={(iso) => {
            setScheduledDate(iso);
            setSubmitError(null);
          }}
        />
        <StartChips
          date={scheduledDate}
          schedule={profile.weeklyAvailability?.schedule}
          value={startTime}
          onChange={(time) => {
            setStartTime(time);
            setSubmitError(null);
          }}
        />
        <DurationChips
          start={startTime}
          end={endTime}
          onChange={(time) => {
            setEndTime(time);
            setSubmitError(null);
          }}
        />
        <ExactWhen forceOpen={!!timeError}>
        <FormLine>
          <Field
            htmlFor="booking-date"
            flex="1 1 180px"
            label={
              <>
                {bookingLabels.dateLabel}
                <Required />
              </>
            }
          >
            {({ id }) => (
              <Input
                id={id}
                type="date"
                value={scheduledDate}
                min={today}
                required
                aria-required="true"
                onChange={(event) => {
                  setScheduledDate(event.target.value);
                  setSubmitError(null);
                }}
              />
            )}
          </Field>
          <Field
            htmlFor="booking-start"
            flex="1 1 140px"
            label={
              <>
                {bookingLabels.startTimeLabel}
                <Required />
              </>
            }
          >
            {({ id }) => (
              <Input
                id={id}
                type="time"
                value={startTime}
                required
                aria-required="true"
                aria-invalid={timeError ? true : undefined}
                aria-describedby={timeDescribedBy}
                onChange={(event) => {
                  setStartTime(event.target.value);
                  setSubmitError(null);
                }}
              />
            )}
          </Field>
          <Field
            htmlFor="booking-end"
            flex="1 1 140px"
            label={
              <>
                {bookingLabels.endTimeLabel}
                <Required />
              </>
            }
          >
            {({ id }) => (
              <Input
                id={id}
                type="time"
                value={endTime}
                required
                aria-required="true"
                aria-invalid={timeError ? true : undefined}
                aria-describedby={timeDescribedBy}
                onChange={(event) => {
                  setEndTime(event.target.value);
                  setSubmitError(null);
                }}
              />
            )}
          </Field>
        </FormLine>
        </ExactWhen>
        {timeError ? (
          <span id="booking-time-error" role="alert" className="nx-error">
            {timeError}
          </span>
        ) : (
          <span id="booking-time-hint" className="nx-hint">
            {t("durationHint")}
          </span>
        )}
        {isMarketplaceHandoff ? null : (
          <RepeatSection
            value={repeat}
            onChange={(next) => {
              setRepeat(next);
              setSubmitError(null);
            }}
            scheduledDate={scheduledDate}
            welperName={displayName}
            promoActive={!!promo.active}
            error={repeatError}
          />
        )}
      </Step>

      {/* 4 — Notes (capped at 2000 characters, as the API requires) */}
      <Step n={4} title={bookingLabels.notesLabel}>
        <div className="nx-field" style={{ flex: "none" }}>
          <div className="nx-bn-label-row">
            <label htmlFor="booking-notes" className="nx-label">
              {bookingLabels.notesLabel}{" "}
              <span className="nx-bn-optional">{bookingLabels.notesOptional}</span>
            </label>
            <span className="nx-small" aria-live="polite">
              {t("notesCount", { count: notes.length, max: NOTES_MAX_LENGTH })}
            </span>
          </div>
          <Textarea
            id="booking-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value.slice(0, NOTES_MAX_LENGTH))}
            placeholder={bookingLabels.notesPlaceholder}
            rows={3}
            maxLength={NOTES_MAX_LENGTH}
          />
        </div>
      </Step>
    </>
  );

  const hasEstimate = durationMinutes !== null && estimatedJobSubtotal !== null;
  const promoEstimate = promo.active?.estimated;
  const originalTotal =
    hasEstimate && promoEstimate ? promoEstimate.originalSubtotalCents / 100 : estimatedJobSubtotal;
  const estimatedTotal =
    hasEstimate && promoEstimate ? promoEstimate.subtotalCents / 100 : estimatedJobSubtotal;
  // Nothing to collapse into once a code is typed or applied: keep it open.
  const promoExpanded = promoOpen || !!promo.code;

  // What the disabled button is waiting for, in the order the form asks for it.
  const missing = [
    !selectedOffering ? t("missing.service") : null,
    !scheduledDate || !startTime || !endTime ? t("missing.when") : null,
    selectedOffering && questionsReady && !requiredQuestionsAnswered ? t("missing.questions") : null,
  ].filter((item): item is string => item !== null);
  const missingText =
    missing.length > 0
      ? t("missing.lead", {
          items: new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(missing),
        })
      : null;

  const summaryReason = readiness.blockReason || (!canSubmit && missingText);
  const side = (
    <section
      id="booking-summary"
      className="nx-card nx-card-pad nx-bn-summary"
      aria-labelledby="booking-summary-heading"
    >
      <div className="nx-bn-welper">
        <Avatar src={profile.profilePhotoUrl} name={displayName} size={48} />
        <div className="nx-bn-welper-text">
          <span className="nx-small">{t("welperLabel")}</span>
          <span className="nx-bn-welper-name">{displayName}</span>
        </div>
      </div>
      {selectedOffering || selectedTime ? (
        <div className="nx-bn-recap">
          {selectedOffering ? (
            <div className="nx-bn-service">
              <strong>
                {formatOfferingCategoryLabel(selectedOffering, categoryDisplayName)}
                {serviceType ? ` · ${serviceType}` : null}
              </strong>
              <span>{rate(selectedOffering.hourlyRate)}</span>
            </div>
          ) : null}
          {selectedTime ? <span>{selectedTime}</span> : null}
        </div>
      ) : null}
      <Divider />

      {/* The one number that matters; everything else sits behind a disclosure. */}
      <div className="nx-bn-total">
        <h2 id="booking-summary-heading" className="nx-bn-total-label">
          {t("estimate.title")}
        </h2>
        <div aria-live="polite" className="nx-bn-total-body">
          {!selectedOffering ? (
            <p className="nx-muted" style={{ margin: 0 }}>
              {t("pickService")}
            </p>
          ) : !hasEstimate || estimatedTotal === null || originalTotal === null ? (
            <p className="nx-muted" style={{ margin: 0 }}>
              {t("pickTime")}
            </p>
          ) : (
            <>
              <p className="nx-bn-total-amount">
                {promoEstimate ? (
                  <>
                    <span className="nx-sr">{t("estimate.was")} </span>
                    <s className="nx-bn-total-was">{formatCurrency(originalTotal, locale)}</s>{" "}
                    <span className="nx-sr">{t("estimate.now")} </span>
                  </>
                ) : null}
                <span>{formatCurrency(estimatedTotal, locale)}</span>
              </p>
              <p className="nx-bn-note">
                {t("estimate.basis", { duration: bookingLabels.formatDuration(durationMinutes) })}
              </p>
            </>
          )}
        </div>
      </div>

      <div className="nx-bn-toggles">
        {selectedOffering ? (
          <div className="nx-bn-disclosure">
            <DisclosureButton
              open={detailsOpen}
              controls="booking-price-details"
              onToggle={() => setDetailsOpen((open) => !open)}
            >
              {t("details.show")}
            </DisclosureButton>
            <div id="booking-price-details" hidden={!detailsOpen} className="nx-bn-panel">
              <KeyValue label={bookingLabels.summaryRate} value={rate(selectedOffering.hourlyRate)} />
              {hasEstimate && originalTotal !== null ? (
                <KeyValue
                  label={t("details.service", {
                    duration: bookingLabels.formatDuration(durationMinutes),
                  })}
                  value={formatCurrency(originalTotal, locale)}
                />
              ) : null}
              {hasEstimate && promoEstimate ? (
                <>
                  <KeyValue
                    label={tPromo("discount")}
                    value={
                      <span className="nx-bn-discount">
                        −{formatCurrency(promoEstimate.discountCents / 100, locale)}
                      </span>
                    }
                  />
                  <KeyValue
                    label={tPromo("discountedSubtotal")}
                    value={
                      <span className="nx-strong">
                        {formatCurrency(promoEstimate.subtotalCents / 100, locale)}
                      </span>
                    }
                  />
                </>
              ) : null}
              {hasEstimate ? <p className="nx-bn-note">{t("details.finalNote")}</p> : null}
              <KeyValue
                label={t("details.cardCheck")}
                value={
                  oneHourHoldSubtotal !== null ? formatCurrency(oneHourHoldSubtotal, locale) : "—"
                }
              />
              <p className="nx-bn-note">{t("details.cardCheckNote")}</p>
            </div>
          </div>
        ) : null}

        <div className="nx-bn-disclosure">
          {promo.code ? (
            <span className="nx-bn-toggle-static">{tPromo("title")}</span>
          ) : (
            <DisclosureButton
              open={promoExpanded}
              controls="booking-promo"
              onToggle={() => setPromoOpen((open) => !open)}
            >
              {tPromo("title")}
            </DisclosureButton>
          )}
          <PromoSection
            id="booking-promo"
            hidden={!promoExpanded}
            promo={promo}
            disabled={!selectedOffering || creating}
          />
        </div>
      </div>

      {submitError ? (
        <Callout tone="red" role="alert">
          {submitError}
        </Callout>
      ) : null}

      {readiness.section}

      {summaryReason ? (
        <p id="booking-ready-reason" role="status" className="nx-bn-ready-reason">
          {summaryReason}
        </p>
      ) : null}
      <Btn
        block
        loading={creating}
        disabled={!canSubmit || creating || !!readiness.blockReason}
        aria-describedby={summaryReason ? "booking-ready-reason" : undefined}
        onClick={() => void handleSubmit()}
      >
        {submitLabel}
      </Btn>

      <p className="nx-bn-note">{t("paymentNote")}</p>

      <div className="nx-bn-disclosure">
        <DisclosureButton
          open={policyOpen}
          controls="booking-policy"
          onToggle={() => setPolicyOpen((open) => !open)}
        >
          {t("policy.show")}
        </DisclosureButton>
        <ul id="booking-policy" hidden={!policyOpen} className="nx-bn-panel nx-bn-policy">
          <li>{t("policy.minimum")}</li>
          <li>{t("policy.cardCheck")}</li>
          <li>{t("policy.charge")}</li>
          <li>{t("policy.cancelFree")}</li>
          <li>{t("policy.cancelFee")}</li>
        </ul>
      </div>
    </section>
  );

  return (
    <Page>
      <EmailVerificationDialog
        open={bookable.dialogOpen}
        onOpenChange={bookable.setDialogOpen}
        email={bookable.email}
        pending={bookable.resendPending}
        onResend={bookable.resend}
      />
      {bookingGate.dialogs}
      {readiness.dialogs}

      {backLink}
      <PageHeader
        title={t("heading", { name: displayName })}
        subtitle={
          isMarketplaceHandoff && handoff?.jobTitle
            ? marketplaceLabels.bookingHandoff.pageSubtitle(handoff.jobTitle)
            : bookingLabels.scheduleWith(displayName)
        }
      />

      {isMarketplaceHandoff && handoff?.jobTitle ? (
        <Callout tone="green">{marketplaceLabels.bookingHandoff.linkedCallout}</Callout>
      ) : null}

      <div className="nx-bn-cols">
        <Columns main={main} side={side} />
      </div>
      <SummaryBar
        label={t("estimate.title")}
        value={
          hasEstimate && estimatedTotal !== null ? formatCurrency(estimatedTotal, locale) : t("bar.noEstimate")
        }
        action={canSubmit && !readiness.blockReason && !repeatError ? t("bar.review") : t("bar.summary")}
      />
    </Page>
  );
}

/**
 * Phone only: the summary sits under the whole form, so a bar keeps the
 * estimate in view and leads to it. It steps aside once the summary shows.
 */
function SummaryBar({ label, value, action }: { label: string; value: string; action: string }) {
  const [summaryVisible, setSummaryVisible] = useState(false);
  useEffect(() => {
    const summary = document.getElementById("booking-summary");
    if (!summary) return;
    const observer = new IntersectionObserver(([entry]) => setSummaryVisible(!!entry?.isIntersecting), {
      threshold: 0.15,
    });
    observer.observe(summary);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="nx-bn-bar" data-hidden={summaryVisible || undefined}>
      <span className="nx-bn-bar-text">
        <span className="nx-small">{label}</span>
        <span className="nx-bn-bar-value">{value}</span>
      </span>
      <a className="nx-btn nx-btn-primary nx-btn-sm" href="#booking-summary">
        {action}
      </a>
    </div>
  );
}
