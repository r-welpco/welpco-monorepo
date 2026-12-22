"use client";

import { errorText } from "@/lib/api/error-text";
import { useQuery } from "@tanstack/react-query";
import { bookingOpeningsQuery } from "@/lib/services/booking-service";
import { useRouter } from "next/navigation";
import { bookingOrigin, restoreBookingOrigin } from "@/lib/search/profile-return";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useServiceQuestionCopy } from "@/lib/i18n/service-question-copy";
import { useLocale, useNow, useTranslations } from "next-intl";
import {
  visitOptions,
  fromMinutes,
  toMinutes,
  openingRangeStart,
  searchPostalCode,
  serviceTodayIso,
  zonedStartMs,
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
import { formatClock, formatClockRange, formatDay, parseDay } from "@/components/next/lib/clock";
import { Select } from "@/components/next/ui/select";
import { EmailVerificationDialog } from "@/components/next/ui/email-verification-dialog";
import { QuestionField } from "@/components/next/ui/question-field";
import { WeekTable } from "@/components/next/ui/week";
import { DayChips, ExactWhen } from "@/components/next/ui/when-picker";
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
  buildAnswerDisplayRows,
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
    <section id={"booking-step-" + n} tabIndex={-1} data-step={n} className="nx-card nx-card-pad nx-bn-step">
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
  searchRef?: string;
  typeId?: string;
  welperId?: string;
  offeringId?: string;
  jobId?: string;
  applicationId?: string;
}

export function BookingNewScreen({
  searchRef,
  typeId,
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
  const router = useRouter();
  const [source] = useState(() => isMarketplaceHandoff ? undefined : bookingOrigin(welperIdProp, searchRef));
  const initial = source?.search;
  const [scheduledDate, setScheduledDate] = useState(initial?.date ?? "");
  const [startTime, setStartTime] = useState(initial?.startTime ?? "");
  const [endTime, setEndTime] = useState(initial?.endTime ?? "");
  const [notes, setNotes] = useState("");
  const [repeat, setRepeat] = useState<RepeatValue>(NO_REPEAT);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [stage, setStage] = useState(1);
  const questionCopy = useServiceQuestionCopy();
  const showStage = useCallback((next: number) => {
    setStage(next);
    requestAnimationFrame(() => {
      const section = document.getElementById(next === 3 ? "booking-summary" : "booking-step-" + next);
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }, []);
  useEffect(() => {
    if (submitError) document.getElementById("booking-failure")?.focus();
  }, [submitError]);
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

  // On phones the selected appointment can be several chips offscreen.
  // Scroll only the strips so the form keeps its focus and vertical position.
  useEffect(() => {
    if (profileLoading) return;
    const rows = document.querySelectorAll<HTMLElement>("#booking-step-2 .nx-when-days, #booking-step-2 .nx-when-chips");
    for (const row of rows) {
      const chip = row.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!chip || row.scrollWidth <= row.clientWidth) continue;
      const bounds = row.getBoundingClientRect();
      const selected = chip.getBoundingClientRect();
      if (selected.left < bounds.left || selected.right > bounds.right) {
        row.scrollLeft += selected.left - bounds.left + (selected.width - bounds.width) / 2;
      }
    }
  }, [profileLoading, stage, scheduledDate, startTime, endTime]);

  const createBooking = useCreateBooking();
  const createSeries = useCreateBookingSeries();
  const creating = createBooking.isPending || createSeries.isPending;
  const bookable = useBookableAction();
  const bookingGate = useBookingGate({ enabled: user?.role === "customer" });

  // The address and card this request will use, shown in the summary. The
  // request stays disabled until the customer can check both details.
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
      questionCategoryOptions.length === 1 ? questionCategoryOptions[0]!.id
      : selectedOffering.id === offeringIdProp && typeId && validIds.has(typeId) ? typeId : "";

    if (nextCategoryId !== selectedQuestionCategoryId) {
      setSelectedQuestionCategoryId(nextCategoryId);
      setAnswers({});
    }
  }, [
    isMarketplaceHandoff,
    questionCategoryOptions,
    offeringIdProp,
    typeId,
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
    if (!durationMinutes || durationOutOfBounds || !selectedOffering) return null;
    return computeSubtotalFromMinutes(selectedOffering.hourlyRate, durationMinutes);
  }, [durationMinutes, durationOutOfBounds, selectedOffering]);

  const now = useNow({ updateInterval: 30_000 }).getTime();
  const today = serviceTodayIso(readiness.serviceTimeZone, now);
  const [preferredMinutes, setPreferredMinutes] = useState(60);
  const length = durationMinutes && !durationOutOfBounds ? durationMinutes : preferredMinutes;
  const { data: openings, isError: loadFailed, refetch: refreshTimes } = useQuery(
    bookingOpeningsQuery(confirmation ? null : welperId, openingRangeStart(today, scheduledDate)),
  );
  const options = useMemo(
    () => visitOptions(openings, scheduledDate, startTime, length, now),
    [openings, scheduledDate, startTime, length, now],
  );
  const fits = !!options.day?.fits && !loadFailed;
  const startMs = zonedStartMs(scheduledDate, startTime, readiness.serviceTimeZone);
  const inPast = startMs !== null && startMs <= now;
  const canSubmit =
    fits && !inPast &&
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

  const serviceType = showServiceTypeField
    ? questionCategoryOptions.find((option) => option.id === selectedQuestionCategoryId)?.name
    : null;
  const selectedService = selectedOffering
    ? formatOfferingCategoryLabel(selectedOffering, categoryDisplayName, serviceType)
    : null;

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
            service: selectedService ?? bookingLabels.serviceLabel,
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
        if (e instanceof Error && /scheduling conflict|not available in the welper|start time must be in the future/i.test(e.message)) {
          void refreshTimes();
          showStage(2);
          return;
        }
        setSubmitError(errorText(e, bookingLabels.createFailed));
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
    refreshTimes,
    showStage,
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
    selectedService,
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
    ) : source && !profileLoading ? (
      <BackLink onClick={() => {
        restoreBookingOrigin(source);
        router.push(source.path, { scroll: false });
      }}>{bookingLabels.backToSearch}</BackLink>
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

  const submitLabel =
    oneHourHoldSubtotal !== null ? bookingLabels.submitRequest : bookingLabels.submitContinue;

  const rate = (amount: number) => t("perHour", { amount: formatCurrency(amount, locale) });

  const timeOrderInvalid = !!startTime && !!endTime && durationMinutes === null;
  const timeError = inPast ? t("flow.pastTime") : timeOrderInvalid
    ? bookingLabels.endAfterStart
    : durationOutOfBounds === "short"
      ? bookingLabels.minDuration
      : durationOutOfBounds === "long"
        ? bookingLabels.maxDuration
        : null;
  const day = parseDay(scheduledDate);
  const selectedTime = !timeError && day && startTime && endTime
    ? [formatDay(day, locale, { short: true }), formatClockRange(startTime, endTime, locale)].join(" · ")
    : null;
  const unavailable = !!selectedTime && !!openings && !fits;
  const nextDate = options.next?.date;
  const nearest = options.day?.nearest;
  const noTimes = options.day?.starts.length === 0 || (openings && !options.next);
  function chooseStart(time: string, minutes: number) {
    const end = (toMinutes(time) ?? 0) + minutes;
    setStartTime(time);
    setEndTime(end < 1440 ? fromMinutes(end) : "");
    setSubmitError(null);
  }
  function chooseDate(date: string) {
    setScheduledDate(date);
    setSubmitError(null);
  }
  const timeDescribedBy = timeError ? "booking-time-error" : "booking-time-hint";

  const showQuestionsBody =
    !!serviceCategoryId &&
    (serviceQuestionsLoading || serviceQuestionsError || displayQuestions.length > 0);

  const serviceReady = !!selectedOffering && !!serviceCategoryId && questionsReady &&
    areRequiredServiceQuestionsAnswered(displayQuestions, answers);
  const scheduleReady = fits && !!selectedTime && !repeatError && requiredQuestionsAnswered;
  const answerRows = buildAnswerDisplayRows(displayQuestions, answers, { copy: questionCopy });
  const savedPostal = searchPostalCode(readiness.postalCode);
  const areaNotice = initial?.postalCode && savedPostal && initial.postalCode !== savedPostal
    ? t("flow.differentArea", { postal: initial.postalCode, saved: savedPostal })
    : null;
  const fromSearch = initial?.date && scheduledDate === initial.date &&
    (initial.startTime ?? "") === startTime && (initial.endTime ?? "") === endTime;
  const visitAddress = readiness.addressLine && (
    <div className="nx-bn-address" data-mismatch={!!areaNotice}>
      <div>
        <strong>{t(areaNotice ? "flow.checkArea" : "flow.serviceAddress")}</strong>
        {areaNotice && <span>{areaNotice}</span>}
        <span>{readiness.addressLine}</span>
      </div>
      <button className="nx-link" type="button" disabled={creating} onClick={readiness.openAddress}>
        {t("flow.changeAddress")}
      </button>
    </div>
  );

  const main = (
    <>
      {/* 1 — Service */}
      <Step n={1} title={bookingLabels.serviceLabel}>
        {fromSearch && day && (
          <div className="nx-bn-mobile nx-bn-intent">
            <strong>{selectedTime ?? formatDay(day, locale, { short: true })}</strong>
            <span>{t("flow.fromSearch")}</span>
          </div>
        )}
        <FormLine>
          {selectedOffering && (offeringId || profile.serviceOfferings.length === 1) ? (
            <div className="nx-bn-selected">
              <Avatar src={profile.profilePhotoUrl} name={displayName} size={48} />
              <div>
                <strong>{serviceTypeIsReadOnly ? selectedService : formatOfferingCategoryLabel(selectedOffering, categoryDisplayName)}</strong>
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

          {selectedOffering && showServiceTypeField && !(serviceTypeIsReadOnly && (offeringId || profile.serviceOfferings.length === 1)) ? (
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
        {showQuestionsBody && (
          <div className="nx-bn-label-row">
            <strong>{bookingLabels.serviceQuestionsTitle}</strong>
            <span className="nx-small">{t("requiredNote")}</span>
          </div>
        )}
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

      {/* 2 — When */}
      <Step n={2} title={bookingLabels.whenTitle}>
        <div className="nx-bn-mobile">{visitAddress}</div>
        {fromSearch && day && (
          <div className="nx-bn-intent">
            <strong>{selectedTime ?? formatDay(day, locale, { short: true })}</strong>
            <span>{t("flow.fromSearch")}</span>
          </div>
        )}
        {profile.weeklyAvailability ? (
          <details className="nx-bn-availability">
            <summary>{availabilityLabels.label}</summary>
            <WeekTable
              availability={profile.weeklyAvailability}
              labels={availabilityLabels}
              locale={locale}
            />
          </details>
        ) : null}
        <div className="nx-when-row" role="group" aria-label={t("flow.length")}>
          <span className="nx-when-row-label">{t("flow.length")}</span>
          <div className="nx-when-chips">
            {[60, 120, 180, 240].map((minutes) => (
              <button type="button" key={minutes} className="nx-chip nx-when-chip"
                aria-pressed={length === minutes}
                onClick={() => {
                  setPreferredMinutes(minutes);
                  if (startTime) chooseStart(startTime, minutes);
                }}>
                {minutes / 60} h
              </button>
            ))}
          </div>
        </div>
        {loadFailed ? (
          <Callout tone="amber">
            {t("flow.loadFailed")} <button type="button" className="nx-link" onClick={() => void refreshTimes()}>{t("flow.retry")}</button>
          </Callout>
        ) : !openings ? <p role="status">{t("flow.checking")}</p> : (
          <>
            <DayChips value={scheduledDate} today={today} openings={options.days} onChange={chooseDate} />
            {openings.flexible && <p className="nx-hint">{t("flow.byRequest", { name: displayName })}</p>}
            <div aria-live="polite" hidden={!noTimes && !unavailable && !!scheduledDate}>
              {noTimes ? (
                <Callout tone="amber">
                  {t("flow.noTimes")}{" "}
                  {nextDate && <button type="button" className="nx-link" onClick={() => chooseDate(nextDate)}>
                    {t("flow.tryDay", { day: formatDay(parseDay(nextDate)!, locale, { short: true }) })}
                  </button>}
                </Callout>
              ) : unavailable ? (
                <Callout tone="amber">
                  {t("flow.taken")}{" "}
                  {nearest && <button type="button" className="nx-link" onClick={() => chooseStart(nearest, length)}>
                    {t("flow.tryDay", { day: formatClock(nearest, locale) })}
                  </button>}
                </Callout>
              ) : !scheduledDate ? <span className="nx-hint">{t("flow.pickDay")}</span> : null}
            </div>
            {!!options.day?.starts.length && (
              <div className="nx-when-row" role="group" aria-label={t("flow.starts")}>
                <span className="nx-when-row-label">{t("flow.starts")}</span>
                <div className="nx-when-chips">
                  {options.day.starts.map((time) => (
                    <button key={time} type="button" className="nx-chip nx-when-chip" aria-pressed={time === startTime}
                      onClick={() => chooseStart(time, length)}>
                      {formatClock(time, locale)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {fits && selectedTime && !fromSearch && (
          <div className="nx-bn-intent" role="status"><strong>{selectedTime}</strong></div>
        )}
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
    </>
  );

  const details = (
    <Step n={3} title={t("flow.review")}>
      {answerRows.length > 0 && (
        <div className="nx-bn-check">
          <div className="nx-bn-label-row">
            <strong>{t("flow.answers")}</strong>
            <button type="button" className="nx-link" onClick={() => showStage(1)}>{t("flow.editAnswers")}</button>
          </div>
          {answerRows.map((row) => <KeyValue key={row.key} label={row.label} value={row.displayValue} />)}
        </div>
      )}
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

  const summaryReason = readiness.blockReason || repeatError || timeError || (loadFailed && t("flow.loadFailed")) || (unavailable && t("flow.taken")) || (!canSubmit && missingText);
  const side = (
    <section
      id="booking-summary"
      tabIndex={-1}
      className="nx-card nx-card-pad nx-bn-summary"
      aria-label={t("flow.review")}
    >
      <div className="nx-bn-visit">
        <div className="nx-bn-welper">
          <Avatar src={profile.profilePhotoUrl} name={displayName} size={44} />
          <div className="nx-bn-welper-text">
            <strong className="nx-bn-welper-name">{displayName}</strong>
            {selectedService && <span className="nx-small">{selectedService}</span>}
          </div>
          <button type="button" className="nx-link" aria-label={t("flow.editService")} onClick={() => showStage(1)}>
            {t("flow.edit")}
          </button>
        </div>
        {selectedTime && (
          <div className="nx-bn-appointment">
            <strong>{selectedTime}</strong>
            <button type="button" className="nx-link" aria-label={t("flow.editWhen")} onClick={() => showStage(2)}>
              {t("flow.edit")}
            </button>
          </div>
        )}
        {repeatSummary && <span className="nx-small">{repeatSummary}</span>}
      </div>

      {areaNotice && <div className="nx-bn-area-warning">
        <Callout tone="amber">{areaNotice}</Callout>
      </div>}
      {readiness.section}

      {/* Keep the estimate distinct from the temporary card check below. */}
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
                {rate(selectedOffering.hourlyRate)} · {bookingLabels.formatDuration(durationMinutes)}
              </p>
            </>
          )}
        </div>
      </div>

      {selectedOffering && oneHourHoldSubtotal !== null && (
        <div className="nx-bn-hold">
          <KeyValue label={t("details.cardCheck")} value={t("details.withTax", { amount: formatCurrency(oneHourHoldSubtotal, locale) })} />
          <p className="nx-bn-note">{t("paymentNote")}</p>
        </div>
      )}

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
        <div id="booking-failure" tabIndex={-1}>
          <Callout tone="red" role="alert">{submitError}</Callout>
        </div>
      ) : null}

      {summaryReason ? (
        <p id="booking-ready-reason" role="status" className="nx-bn-ready-reason">
          {summaryReason}
        </p>
      ) : null}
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
          {!selectedOffering && <li>{t("policy.cardCheck")}</li>}
          <li>{t("policy.charge")}</li>
          {!isMarketplaceHandoff && !repeatSummary && <li>{t("policy.expiry")}</li>}
          <li>{t("policy.cancelFree")}</li>
          <li>{t("policy.cancelFee")}</li>
        </ul>
      </div>
      <div className="nx-bn-request">
        {hasEstimate && estimatedTotal !== null && oneHourHoldSubtotal !== null && (
          <div className="nx-bn-mobile nx-bn-payment-line">
            <strong>{t("flow.estimate", { amount: formatCurrency(estimatedTotal, locale) })}</strong>
            <span>{t("flow.hold", { amount: formatCurrency(oneHourHoldSubtotal, locale) })}</span>
          </div>
        )}
        <Btn
          block
          loading={creating}
          disabled={!canSubmit || creating || !!readiness.blockReason || !!repeatError}
          aria-describedby={summaryReason ? "booking-ready-reason" : undefined}
          onClick={() => void handleSubmit()}
        >
          {submitLabel}
        </Btn>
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

      <div className="nx-bn-cols" data-stage={stage}>
        <nav className="nx-bn-mobile nx-bn-progress" aria-label={t("flow.steps")}>
          {[t("flow.service"), t("flow.when"), t("flow.review")].map((label, index) => (
            <button
              key={label}
              type="button"
              aria-current={stage === index + 1 ? "step" : undefined}
              disabled={creating || index + 1 > stage}
              onClick={() => showStage(index + 1)}
            >
              {index + 1} · {label}
            </button>
          ))}
        </nav>
        <div className="nx-bn-layout">
          <div className="nx-cols-main">{main}</div>
          <aside className="nx-cols-side">{side}</aside>
          {details}
        </div>
        {stage < 3 && (
          <div className="nx-bn-mobile nx-bn-continue">
            <span aria-live="polite">
              {stage === 1
                ? serviceReady ? selectedService : t("flow.complete")
                : estimatedTotal !== null && !timeError
                  ? t("flow.estimate", { amount: formatCurrency(estimatedTotal, locale) })
                  : t("bar.noEstimate")}
            </span>
            <Btn disabled={stage === 1 ? !serviceReady : !scheduleReady} onClick={() => showStage(stage + 1)}>
              {stage === 1 ? (selectedTime ? t("flow.checkTime") : t("flow.chooseTime")) : t("flow.review")}
            </Btn>
          </div>
        )}
      </div>
    </Page>
  );
}
