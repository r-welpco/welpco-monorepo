"use client";

import { Reschedule } from "./reschedule";

/**
 * Booking detail for customers and welpers (v2 layout).
 *
 * The rules, API calls and copy are the classic booking detail screen's; only
 * the page structure changes. The first screenful is the status, the one
 * thing to do next, the details and the other person. History, price, receipt
 * and payment detail sit behind "More details"; secondary actions sit in a
 * "More actions" menu.
 */

import { JobContext, RequestAmount } from "@/components/next/ui/job-context";
import { formatClockRange, formatMoment } from "@/components/next/lib/clock";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { loadStripe } from "@stripe/stripe-js";
import { ChevronDown, Eye, MessageCircle } from "lucide-react";
import { useNow, useTranslations } from "next-intl";
import { bookingWindowEnded } from "@welpco/domain";
import { ConfirmDialog } from "@/components/next/ui/dialog";
import { ApiClientError, EmailVerificationRequiredError } from "@/lib/api/client";
import {
  canMessageBookingParticipant,
  canReportDisputeForBooking,
} from "@/lib/booking/dispute-report-window";
import { publicWelperDisplayName } from "@/lib/display-name";
import { useBookableAction } from "@/lib/hooks/use-bookable-action";
import {
  useBookingReview,
  useCreateBookingReview,
  useUpdateBookingReview,
} from "@/lib/hooks/use-booking-review";
import {
  useAcceptBooking,
  useBookingById,
  useCancelBooking,
  useCheckInBooking,
  useDeclineBooking,
  useServiceQuestionsForCategories,
  useSubmitServiceReceipt,
} from "@/lib/hooks/use-bookings";
import { useBookingDispute, useCreateDispute } from "@/lib/hooks/use-disputes";
import { useCreateBookingPaymentIntent } from "@/lib/hooks/use-payments";
import { usePublicWelperProfile } from "@/lib/hooks/use-service-discovery";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import {
  useDisputeFormCategoryLabels,
} from "@/lib/i18n/dispute-labels";
import { useServiceQuestionCopy } from "@/lib/i18n/service-question-copy";
import {
  useCustomerBookingDetailLabels,
  useCustomerPreviewLabels,
  useDashboardCommonLabels,
  useWelperBookingDetailLabels,
  useWelperBookingsLabels,
} from "@/lib/i18n/use-dashboard-labels";
import { uploadDisputeEvidence } from "@/lib/services/dispute-evidence-upload-service";
import { buildAnswerLabelMap } from "@/lib/services/service-questions-utils";
import { formatOfferingCategoryLabel } from "@/lib/utils/category-utils";
import { useAuthStore } from "@/stores/authStore";
import { CustomerPreviewDialog } from "@/components/next/ui/customer-preview-dialog";
import { Menu, MenuItem, MenuSeparator } from "@/components/next/ui/menu";
import { UserSafetyMenu } from "@/components/next/safety/user-safety-menu";
import { EmailVerificationDialog } from "@/components/next/ui/email-verification-dialog";
import { isLateCancellation } from "@/components/next/lib/booking-schedule";
import { useBookingListLocation } from "@/components/next/lib/booking-navigation";
import { CategoryIcon } from "@/components/next/lib/category-icon";
import { customerBookingAmount } from "@welpco/domain";
import { bookingStatusTone, useBookingStatusText } from "@/components/next/lib/booking-status";
import { directionsDestination, directionsUrl, isTravelStatus } from "@/components/next/lib/maps";
import { useBookingAutoRefresh } from "@/components/next/lib/use-booking-auto-refresh";
import {
  Avatar,
  BackLink,
  Badge,
  Btn,
  Callout,
  Card,
  Columns,
  Divider,
  EmptyState,
  KeyValue,
  LinkBtn,
  Page,
  Section,
  Skeleton,
} from "@/components/next/ui";
import {
  DISPUTABLE_STATUSES,
  formatDate,
  type ConfirmKind,
  type TimelineEvent,
  type TimelineKey,
} from "./helpers";
import { PaymentCard } from "./payment-card";
import { PromoDetails } from "./promo-details";
import { ReceiptCard } from "./receipt-card";
import { ReceiptDialog } from "./receipt-dialog";
import { ReportDialog } from "./report-dialog";
import { ReviewDialog } from "./review-dialog";
import { StarsInput } from "@/components/next/ui/stars";
import { DisputeStatusPill } from "../disputes/dispute-status";
import { AddToCalendar } from "./add-to-calendar";
import { BookingTimeline } from "./timeline";
import { SeriesCard } from "./series-card";
import "./booking-detail.css";


const ADDRESS_ORDER = ["line1", "line2", "city", "province", "region", "postalCode"];

interface ConfirmConfig {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  variant: "primary" | "danger";
  reasonField?: { label: string; placeholder?: string; required?: boolean };
  pending: boolean;
  onConfirm: (reason?: string) => void;
}

export function BookingDetailScreen({ bookingId }: { bookingId: string }) {
  const t = useTranslations("next.bookingDetail");
  const tBookings = useTranslations("next.bookings");
  const bookingsHref = "/dashboard/bookings" + useBookingListLocation().query;
  const now = useNow({ updateInterval: 30_000 }).getTime();
  const tHomeBooking = useTranslations("next.home.booking");
  const tCommon = useTranslations("next.shell.common");
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const {
    data: booking,
    isLoading,
    isError,
    error,
    refetch: refetchBooking,
  } = useBookingById(bookingId);
  const { data: welperProfile } = usePublicWelperProfile(booking?.welperId ?? null);

  const [mutationError, setMutationError] = useState<string | null>(null);
  // Accepting needs a completed payout account: the accept mutation fails with
  // PAYOUT_ACCOUNT_REQUIRED and we point the welper at payout setup instead of
  // showing the generic error.
  const [payoutRequired, setPayoutRequired] = useState(false);
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);
  // Stars tapped on the page itself carry into the review dialog.
  const [presetRating, setPresetRating] = useState(0);
  const inlineStarsLabelId = useId();
  const [reviewTarget, setReviewTarget] = useState<"customer" | "welper" | null>(null);
  const [disputeDialogOpen, setDisputeDialogOpen] = useState(false);
  const [paymentActionError, setPaymentActionError] = useState<string | null>(null);
  const [receiptDialogOpen, setReceiptDialogOpen] = useState(false);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind | null>(null);
  // Decided when the cancel dialog opens, i.e. when the customer is deciding.
  const [cancelIsLate, setCancelIsLate] = useState(false);
  // null = follow the default (open only when something inside needs a look).
  const [moreOpenChoice, setMoreOpenChoice] = useState<boolean | null>(null);
  const moreDetailsId = useId();
  // A menu item opens its dialog only once the menu has closed and focus is
  // back on the menu button, so closing the dialog returns focus there.
  const pendingMenuAction = useRef<(() => void) | null>(null);
  const queueMenuAction = useCallback((action: () => void) => {
    pendingMenuAction.current = action;
  }, []);
  const runMenuAction = useCallback(() => {
    const action = pendingMenuAction.current;
    pendingMenuAction.current = null;
    if (action) setTimeout(action, 0);
  }, []);
  const [checkInWindowReachedForBooking, setCheckInWindowReachedForBooking] = useState<
    string | null
  >(null);
  const [previewCustomerId, setPreviewCustomerId] = useState<string | null>(null);
  const [previewCustomerFallback, setPreviewCustomerFallback] = useState<{
    name: string;
    photoUrl: string | null;
  } | null>(null);

  const acceptMutation = useAcceptBooking();
  const declineMutation = useDeclineBooking();
  const cancelMutation = useCancelBooking();
  const checkInMutation = useCheckInBooking();
  const submitReceiptMutation = useSubmitServiceReceipt();

  // The BFF email-verified guard answers 403; show the focused dialog with a
  // one-click resend instead of an inline error.
  const bookable = useBookableAction();
  const handleBookableError = useCallback(
    (err: unknown, fallback: string): string | null => {
      if (err instanceof EmailVerificationRequiredError) {
        bookable.setDialogOpen(true);
        return null;
      }
      return err instanceof Error ? err.message : fallback;
    },
    [bookable],
  );

  const bookingAllowsReview =
    booking?.status === "completed" || booking?.status === "payment_released";
  const shouldFetchDispute =
    !!booking &&
    (booking.status === "disputed" || DISPUTABLE_STATUSES.includes(booking.status));

  const { data: bookingReview, isSuccess: reviewQuerySuccess } = useBookingReview(bookingId, {
    enabled: bookingAllowsReview,
  });
  const createReviewMutation = useCreateBookingReview(bookingId);
  const updateReviewMutation = useUpdateBookingReview(bookingId);

  const { data: bookingDispute, isSuccess: disputeQuerySuccess } = useBookingDispute(bookingId, {
    enabled: shouldFetchDispute,
  });
  const createDisputeMutation = useCreateDispute(bookingId);
  const bookingPayIntentMutation = useCreateBookingPaymentIntent(bookingId);
  const canDispute =
    !!booking &&
    !!user?.id &&
    (booking.customerId === user.id || booking.welperId === user.id) &&
    DISPUTABLE_STATUSES.includes(booking.status) &&
    canReportDisputeForBooking(booking);
  const hasDispute = disputeQuerySuccess && bookingDispute != null;

  const isWelper = user?.role === "welper";
  const isCustomer = user?.role === "customer";
  const welperBookings = useWelperBookingsLabels();
  const welperDetail = useWelperBookingDetailLabels();
  // The Welper's list is called "My jobs" in the menu; the way back says the same.
  const backLabel = isWelper ? t("backToJobs") : welperDetail.backToBookings;
  const customerDetail = useCustomerBookingDetailLabels();
  const disputeFormCategories = useDisputeFormCategoryLabels();
  const customerPreviewLabels = useCustomerPreviewLabels();
  const serviceQuestionCopy = useServiceQuestionCopy();
  const commonLabels = useDashboardCommonLabels();
  const bookingStatusText = useBookingStatusText();
  const dateLocale = useDateFnsLocale();
  const categoryDisplayName = useCategoryDisplayName();

  // Follow the other person's actions without a manual reload; held back
  // while a dialog is open so nothing changes under the user's hands.
  useBookingAutoRefresh(
    booking?.status,
    refetchBooking,
    confirmKind != null || reviewDialogOpen || disputeDialogOpen || receiptDialogOpen,
  );

  const expired = booking?.cancellationSource === "request_expired";
  const timelineLabel = useCallback(
    (key: TimelineKey) => expired && key === "cancelled" ? tBookings("status.expired") : welperDetail.timelineLabels[key],
    [expired, tBookings, welperDetail],
  );
  const actions = booking?.availableActions ?? [];
  const showCheckIn = isWelper && booking?.status === "accepted";
  const backendAllowsCheckIn = actions.includes("check-in");
  const checkInWindowReached = booking?.id === checkInWindowReachedForBooking;
  const canCheckIn = backendAllowsCheckIn || checkInWindowReached;

  // Enable the check-in button the moment the window opens, without a refetch.
  useEffect(() => {
    if (!showCheckIn || backendAllowsCheckIn || !booking?.id || !booking.checkInAvailableAt) {
      return;
    }
    const availableAtMs = Date.parse(booking.checkInAvailableAt);
    if (Number.isNaN(availableAtMs)) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const updateAvailability = () => {
      const remainingMs = availableAtMs - Date.now();
      if (remainingMs <= 0) {
        setCheckInWindowReachedForBooking(booking.id);
        return;
      }
      timer = setTimeout(updateAvailability, Math.min(remainingMs + 250, 2_147_000_000));
    };
    timer = setTimeout(updateAvailability, 0);
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [backendAllowsCheckIn, booking?.checkInAvailableAt, booking?.id, showCheckIn]);

  const checkInHint = canCheckIn
    ? welperDetail.checkInArrivalHint
    : booking?.checkInAvailableAt
      ? welperDetail.checkInAvailableAt(booking.checkInAvailableAt, booking.timezoneName)
      : welperDetail.checkInTooEarly;

  const paymentPhase = booking?.paymentPhase ?? "none";
  const isOwnCustomer = !!booking && isCustomer && user?.id === booking.customerId;
  const needsCustomerAuthorization =
    !!booking &&
    isOwnCustomer &&
    booking.status === "accepted" &&
    booking.totalPrice != null &&
    booking.totalPrice > 0;
  /** Manual authorize only if the hold did not complete at accept. */
  const showAuthorizePayment =
    needsCustomerAuthorization &&
    (paymentPhase === "none" ||
      paymentPhase === "pending" ||
      paymentPhase === "requires_action" ||
      paymentPhase === "canceled" ||
      paymentPhase === "failed");
  const showReceiptBalancePayment =
    !!booking &&
    isOwnCustomer &&
    booking.status === "completed" &&
    paymentPhase === "requires_action";
  const showPaymentCard = !!booking && (needsCustomerAuthorization || showReceiptBalancePayment);
  const paymentNeedsAction = showAuthorizePayment || showReceiptBalancePayment;
  const canDownloadReceipt =
    !!booking && isOwnCustomer && !!booking.serviceReceipt && booking.paymentPhase === "captured";

  const handleAuthorizePayment = useCallback(async () => {
    if (!bookingId) return;
    setPaymentActionError(null);
    try {
      const res = await bookingPayIntentMutation.mutateAsync();
      const pk = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
      if (res.requiresAction && res.clientSecret && pk) {
        const stripe = await loadStripe(pk);
        if (!stripe) {
          throw new Error(customerDetail.payment.paymentUiLoadFailed);
        }
        const { error: stripeError } = await stripe.confirmCardPayment(res.clientSecret);
        if (stripeError) {
          throw new Error(stripeError.message ?? customerDetail.payment.authenticationFailed);
        }
        await bookingPayIntentMutation.mutateAsync();
        await refetchBooking();
      }
    } catch (e) {
      // Payment-intent creation is email-verification gated on the BFF.
      if (e instanceof EmailVerificationRequiredError) {
        bookable.setDialogOpen(true);
        return;
      }
      setPaymentActionError(
        e instanceof Error ? e.message : customerDetail.payment.authorizeFailed,
      );
    }
  }, [bookingId, bookingPayIntentMutation, bookable, customerDetail.payment, refetchBooking]);

  const paymentClientSecret = booking?.paymentClientSecret;
  const handleCompleteReceiptBalance = useCallback(async () => {
    if (!bookingId || !paymentClientSecret) return;
    setPaymentActionError(null);
    try {
      const pk = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
      if (!pk) throw new Error(customerDetail.payment.stripeNotConfigured);
      const stripe = await loadStripe(pk);
      if (!stripe) throw new Error(customerDetail.payment.paymentUiLoadFailed);
      const { error: stripeError } = await stripe.confirmCardPayment(paymentClientSecret);
      if (stripeError) throw new Error(stripeError.message ?? customerDetail.payment.paymentFailed);
      await queryClient.invalidateQueries({ queryKey: ["booking", bookingId] });
    } catch (e) {
      setPaymentActionError(e instanceof Error ? e.message : customerDetail.payment.paymentFailed);
    }
  }, [bookingId, paymentClientSecret, queryClient, customerDetail.payment]);

  const welperDisplayName = useMemo(() => publicWelperDisplayName(welperProfile), [welperProfile]);

  const serviceOfferingId = booking?.serviceOfferingId;
  const bookingOffering = useMemo(() => {
    if (!welperProfile?.serviceOfferings || !serviceOfferingId) return null;
    return welperProfile.serviceOfferings.find((o) => o.id === serviceOfferingId) ?? null;
  }, [welperProfile, serviceOfferingId]);

  const serviceOfferingName = useMemo(() => {
    if (!bookingOffering) return null;
    return formatOfferingCategoryLabel(bookingOffering, categoryDisplayName);
  }, [bookingOffering, categoryDisplayName]);

  const questionCategoryIds = useMemo(() => {
    if (!bookingOffering) return [];
    const ids = new Set<string>([bookingOffering.serviceCategoryId]);
    for (const sub of bookingOffering.subcategories ?? []) ids.add(sub.id);
    for (const id of bookingOffering.subcategoryIds ?? []) ids.add(id);
    return [...ids];
  }, [bookingOffering]);

  const { data: serviceQuestionsForAnswers } =
    useServiceQuestionsForCategories(questionCategoryIds);

  const customerDisplayFirstName = booking?.customerFirstName?.trim() || null;
  const customerDisplayPhotoUrl = booking?.customerPhotoUrl ?? null;

  const bookingAnswers = booking?.answers;
  const bookingAnswerRows = useMemo(() => {
    if (!bookingAnswers) return [];
    const labelMap = buildAnswerLabelMap(serviceQuestionsForAnswers ?? [], serviceQuestionCopy);
    return Object.entries(bookingAnswers).map(([questionId, value]) => {
      const meta = labelMap.get(questionId);
      return {
        key: questionId,
        label: meta?.label ?? welperDetail.additionalDetail,
        displayValue: meta ? meta.format(value) : String(value),
      };
    });
  }, [
    bookingAnswers,
    serviceQuestionsForAnswers,
    serviceQuestionCopy,
    welperDetail.additionalDetail,
  ]);

  const timelineEvents = useMemo<TimelineEvent[]>(() => {
    if (!booking) return [];
    const events: TimelineEvent[] = [{ key: "created", date: booking.createdAt }];
    if (booking.acceptedAt) events.push({ key: "accepted", date: booking.acceptedAt });
    if (booking.checkedInAt) events.push({ key: "checkedIn", date: booking.checkedInAt });
    if (booking.checkedOutAt) events.push({ key: "checkedOut", date: booking.checkedOutAt });
    if (booking.serviceReceipt) {
      events.push({
        key: "receiptSent",
        date: booking.serviceReceipt.sentToCustomerAt ?? booking.serviceReceipt.confirmedAt,
      });
    }
    if (booking.completedAt) events.push({ key: "completed", date: booking.completedAt });
    if (booking.cancelledAt) events.push({ key: "cancelled", date: booking.cancelledAt });
    if (booking.declinedAt) events.push({ key: "declined", date: booking.declinedAt });
    return events;
  }, [booking]);

  // ── Loading ────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <Page>
        <BackLink href={bookingsHref}>{backLabel}</BackLink>
        <div role="status" aria-label={tCommon("loading")} className="nx-col nx-gap-6">
          <div className="nx-col nx-gap-3">
            <Skeleton width={96} height={26} />
            <Skeleton width="55%" height={38} />
            <Skeleton width="40%" height={20} />
          </div>
          <Card className="nx-card-pad">
            <Skeleton width="30%" height={22} />
            <Skeleton width="80%" height={16} />
            <Skeleton width="70%" height={16} />
            <Skeleton width="50%" height={16} />
          </Card>
          <Card className="nx-card-pad">
            <Skeleton width="25%" height={22} />
            <Skeleton width="70%" height={16} />
            <Skeleton width="60%" height={16} />
          </Card>
        </div>
      </Page>
    );
  }

  // ── Error / not found ──────────────────────────────────────────────────

  if (isError || !booking) {
    return (
      <Page>
        <BackLink href={bookingsHref}>{backLabel}</BackLink>
        <Card as="div">
          <div role="alert">
            <EmptyState
              title={isError ? welperDetail.loadFailed : customerDetail.notFoundTitle}
              action={
                <div className="nx-row nx-gap-2" style={{ justifyContent: "center" }}>
                  {isError ? (
                    <Btn onClick={() => void refetchBooking()}>{tCommon("retry")}</Btn>
                  ) : null}
                  <LinkBtn href={bookingsHref} variant="secondary">
                    {backLabel}
                  </LinkBtn>
                </div>
              }
            >
              {error instanceof Error ? error.message : welperDetail.notFoundHint}
            </EmptyState>
          </div>
        </Card>
      </Page>
    );
  }

  const canShowReviewInActions =
    reviewQuerySuccess &&
    !reviewDialogOpen &&
    bookingAllowsReview &&
    ((isCustomer && user?.id === booking.customerId) ||
      (isWelper && user?.id === booking.welperId));
  const showLeaveReviewAction = canShowReviewInActions && bookingReview === null;
  const showExistingReview = canShowReviewInActions && bookingReview != null;

  const openNewReviewDialog = () => {
    setReviewTarget(isWelper ? "customer" : "welper");
    setReviewDialogOpen(true);
  };
  const openEditReviewDialog = () => {
    if (!bookingReview) return;
    setReviewTarget(bookingReview.reviewerType === "customer" ? "welper" : "customer");
    setReviewDialogOpen(true);
  };
  const closeReviewDialog = () => {
    setReviewDialogOpen(false);
    setPresetRating(0);
    setReviewTarget(null);
  };

  const reviewMutationError =
    (createReviewMutation.error instanceof Error
      ? createReviewMutation.error.message
      : undefined) ??
    (updateReviewMutation.error instanceof Error ? updateReviewMutation.error.message : undefined);
  const reviewMutationPending = createReviewMutation.isPending || updateReviewMutation.isPending;

  // ── Confirm dialog config (same copy and handlers as classic) ──────────

  const confirmConfig: Record<ConfirmKind, ConfirmConfig> = {
    accept: {
      title: welperBookings.confirm.acceptTitle,
      description: welperBookings.confirm.acceptDescription,
      confirmLabel: welperBookings.confirm.acceptConfirm,
      cancelLabel: welperBookings.confirm.acceptCancel,
      variant: "primary",
      pending: acceptMutation.isPending,
      onConfirm: () => {
        setMutationError(null);
        setPayoutRequired(false);
        acceptMutation.mutate(bookingId, {
          onSuccess: () => setConfirmKind(null),
          onError: (err) => {
            if (err instanceof ApiClientError && err.code === "PAYOUT_ACCOUNT_REQUIRED") {
              setPayoutRequired(true);
            } else {
              setMutationError(handleBookableError(err, welperBookings.acceptFailed));
            }
            setConfirmKind(null);
          },
        });
      },
    },
    decline: {
      title: welperBookings.confirm.declineTitle,
      description: welperBookings.confirm.declineDescription,
      confirmLabel: welperBookings.confirm.declineConfirm,
      cancelLabel: welperBookings.confirm.declineCancel,
      variant: "danger",
      reasonField: {
        label: welperBookings.confirm.declineReasonLabel,
        placeholder: welperBookings.confirm.declineReasonPlaceholder,
      },
      pending: declineMutation.isPending,
      onConfirm: (reason) => {
        setMutationError(null);
        declineMutation.mutate(
          { bookingId, reason: reason || undefined },
          {
            onSuccess: () => setConfirmKind(null),
            onError: (err) => {
              setMutationError(handleBookableError(err, welperBookings.declineFailed));
              setConfirmKind(null);
            },
          },
        );
      },
    },
    "check-in": {
      title: welperDetail.confirmCheckIn.title,
      description: welperDetail.confirmCheckIn.description,
      confirmLabel: welperDetail.confirmCheckIn.confirm,
      cancelLabel: welperDetail.confirmCheckIn.cancel,
      variant: "primary",
      pending: checkInMutation.isPending,
      onConfirm: () => {
        setMutationError(null);
        checkInMutation.mutate(bookingId, {
          onSuccess: () => setConfirmKind(null),
          onError: (err) => {
            setMutationError(
              err instanceof ApiClientError && err.code === "CHECK_IN_TOO_EARLY"
                ? welperDetail.checkInTooEarly
                : handleBookableError(err, welperDetail.checkInFailed),
            );
            setConfirmKind(null);
          },
        });
      },
    },
    cancel: {
      title: welperBookings.confirm.cancelTitle,
      description: isWelper ? (
        welperBookings.confirm.cancelDescription
      ) : cancelIsLate ? (
        <>
          <strong className="nx-booking-detail-warn">{t("lateCancelWarning")}</strong>
          {welperBookings.confirm.cancelDescriptionCustomer}
        </>
      ) : (
        welperBookings.confirm.cancelDescriptionCustomer
      ),
      confirmLabel: welperBookings.confirm.cancelConfirm,
      cancelLabel: welperBookings.confirm.cancelCancel,
      variant: "danger",
      reasonField: {
        label: welperBookings.confirm.cancelReasonLabel,
        placeholder: welperBookings.confirm.cancelReasonPlaceholder,
        required: true,
      },
      pending: cancelMutation.isPending,
      onConfirm: (reason) => {
        setMutationError(null);
        cancelMutation.mutate(
          {
            bookingId,
            reason: reason || undefined,
            timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
          },
          {
            onSuccess: () => setConfirmKind(null),
            onError: (err) => {
              setMutationError(handleBookableError(err, welperBookings.cancelFailed));
              setConfirmKind(null);
            },
          },
        );
      },
    },
    modify: {
      title: welperBookings.confirm.modifyTitle,
      description: (
        <>
          <span>{t("change.intro")}</span>
          <ol className="nx-change-steps">
            <li>{isWelper ? t("change.messageCustomer") : t("change.messageWelper")}</li>
            <li>{isWelper ? t("change.customerRebooks") : t("change.rebook")}</li>
          </ol>
          <strong>{t("change.fee")}</strong>
        </>
      ),
      confirmLabel: welperBookings.confirm.modifyConfirm,
      cancelLabel: welperBookings.confirm.modifyCancel,
      variant: "primary",
      pending: false,
      onConfirm: () => setConfirmKind(null),
    },
  };
  const activeConfirm = confirmKind ? confirmConfig[confirmKind] : null;

  // ── Derived display values ─────────────────────────────────────────────

  const shortId = booking.id.slice(-8).toUpperCase();
  const price = isCustomer ? customerBookingAmount(booking) : null;
  const earningsCents = booking.welperEarningsCents ?? booking.welperEstimatedEarningsCents;
  const priceLabel = price ? tBookings(`amount.${price.kind}`) : welperDetail.agreedTotal;
  const amount = isCustomer ? price?.dollars : booking.totalPrice;
  const formattedTotal = amount != null ? welperDetail.formatCurrency(amount) : null;
  const formattedRate =
    booking.hourlyRate != null ? welperDetail.formatCurrency(booking.hourlyRate) : null;
  // Same wording as the Home rows: "Pet Care · Dog Walks with Jane D.".
  const offeringText =
    booking.offeringLabel
      ?.split(" · ")
      .map((part) => categoryDisplayName(part.trim()))
      .join(" · ") || serviceOfferingName;
  const serviceTitle = offeringText ?? t("bookingFallback");
  const otherName = isWelper ? booking.customerFirstName?.trim() : booking.welperDisplayName?.trim();
  const pageTitle =
    offeringText && otherName
      ? isWelper
        ? tHomeBooking("serviceFor", { service: offeringText, customer: otherName })
        : tHomeBooking("serviceWith", { service: offeringText, welper: otherName })
      : serviceTitle;
  const visitDate = booking.scheduledDate ? formatDate(booking.scheduledDate, dateLocale) : welperDetail.scheduleTbd;
  const visitTime = formatClockRange(booking.scheduledStartTime, booking.scheduledEndTime, dateLocale);
  const duration = booking.durationMinutes != null ? welperDetail.formatDuration(booking.durationMinutes) : null;
  const whenLine = [visitDate, visitTime, duration].filter(Boolean).join(" · ");
  const addressLine =
    booking.address && Object.keys(booking.address).length > 0
      ? // Street first, then the city; unknown keys keep their place after them.
        [
          ...ADDRESS_ORDER.map((key) => booking.address?.[key]),
          ...Object.entries(booking.address)
            .filter(([key]) => !ADDRESS_ORDER.includes(key) && key !== "country")
            .map(([, value]) => value),
        ]
          .filter(Boolean)
          .join(", ")
      : null;

  const customerName = customerDisplayFirstName ?? t("yourCustomer");
  const welperName = welperDisplayName ?? t("yourWelper");

  const welperCanAccept = isWelper && actions.includes("accept");
  const welperCanDecline = isWelper && actions.includes("decline");
  const welperCanCheckOut = isWelper && actions.includes("check-out");
  const showWelperStep = welperCanAccept || welperCanDecline || showCheckIn || welperCanCheckOut;
  const showCancelActions = actions.includes("cancel") && !(isWelper && actions.includes("decline"));
  const canMessage = !!user?.id && canMessageBookingParticipant(booking);
  const canReportProblem = canDispute && !hasDispute;
  // One next-step card at a time: the welper's step, then payment, then the review.
  const nextStep: "welper" | "payment" | "review" | null = showWelperStep
    ? "welper"
    : paymentNeedsAction
      ? "payment"
      : showLeaveReviewAction
        ? "review"
        : null;
  const reviewInMenu = showLeaveReviewAction && nextStep !== "review";
  const showMoreActions = showCancelActions || canReportProblem || reviewInMenu;

  const openCancelDialog = () => {
    setCancelIsLate(isOwnCustomer && isLateCancellation(booking));
    setConfirmKind("cancel");
  };

  const receiptCard = booking.serviceReceipt ? (
    <ReceiptCard
      booking={booking}
      receipt={booking.serviceReceipt}
      canDownload={canDownloadReceipt}
      canReportProblem={canReportProblem}
      isOwnCustomer={isOwnCustomer}
    />
  ) : null;

  // "More details" opens by itself when the customer has a receipt to check.
  const moreNeedsAttention =
    isOwnCustomer && booking.status === "completed" && !!booking.serviceReceipt;
  const moreOpen = moreOpenChoice ?? moreNeedsAttention;

  // At most one callout; anything else is a quiet line under the title.
  const callout: "payout" | "error" | "dispute" | null = payoutRequired
    ? "payout"
    : mutationError
      ? "error"
      : booking.status === "disputed"
        ? "dispute"
        : null;

  const paymentCard = showPaymentCard ? (
    <PaymentCard
      booking={booking}
      needsCustomerAuthorization={needsCustomerAuthorization}
      showAuthorizePayment={showAuthorizePayment}
      showReceiptBalancePayment={showReceiptBalancePayment}
      error={paymentActionError}
      authorizing={bookingPayIntentMutation.isPending}
      onAuthorize={() => void handleAuthorizePayment()}
      onPayBalance={() => void handleCompleteReceiptBalance()}
    />
  ) : null;

  // ── Main content ───────────────────────────────────────────────────────

  const deadline = booking.status === "pending" && booking.requestExpiresAt
    ? new Intl.DateTimeFormat(dateLocale.code, {
        month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
        timeZone: booking.timezoneName ?? undefined, timeZoneName: "short",
      }).format(new Date(booking.requestExpiresAt))
    : null;
  const seenAt = formatMoment(booking.welperSeenAt, dateLocale);

  return (
    <Page>
      <EmailVerificationDialog
        open={bookable.dialogOpen}
        onOpenChange={bookable.setDialogOpen}
        email={bookable.email}
        pending={bookable.resendPending}
        onResend={bookable.resend}
      />

      <BackLink href={bookingsHref}>{backLabel}</BackLink>

      {/* aria-live so status changes after an action are announced. */}
      <div className="nx-col nx-gap-2 nx-booking-hero" aria-live="polite">
        <div className="nx-visit-meta">
          {isCustomer && <CategoryIcon name={booking.offeringLabel ?? ""} size={22} />}
          <Badge tone={bookingStatusTone(booking.status)}>
            {bookingStatusText(booking.status, isWelper, booking.cancellationSource)}
          </Badge>
          <AddToCalendar key={booking.id} booking={booking} service={serviceTitle} when={whenLine} now={now} />
        </div>
        <h1 className="nx-h1">{pageTitle.replaceAll(" · ", "\u00a0· ")}</h1>
        <p className="nx-lead nx-visit-schedule">
          <span>{visitDate}</span>
          {visitTime && <span>{visitTime}</span>}
          {duration && <span className="nx-muted">{duration}</span>}
        </p>
        {isCustomer && formattedTotal && (
          price?.kind === "receipt" && receiptCard ? (
            <details className="nx-visit-receipt" open={moreNeedsAttention}>
              <summary className="nx-visit-price">
                <span>{priceLabel}</span>
                <strong>{formattedTotal}</strong>
                <ChevronDown size={18} aria-hidden />
              </summary>
              {receiptCard}
            </details>
          ) : (
            <div className="nx-visit-price">
              <span>{priceLabel}</span>
              <strong>{formattedTotal}</strong>
            </div>
          )
        )}
        {isWelper && !expired && earningsCents != null && !welperCanAccept ? (
          <div className="nx-visit-price">
            <span>{t(booking.welperEarningsCents != null ? "youEarn" : "estEarn")}</span>
            <strong>{welperDetail.formatCurrency(earningsCents / 100)}</strong>
          </div>
        ) : null}
        {bookingWindowEnded(booking, now) ? (
          <Badge tone="amber">{tBookings("elapsed")}</Badge>
        ) : null}
        {expired ? (
          <>
            <p className="nx-booking-detail-p">{t(isWelper ? "expiry.missed" : "expiry.closed")}</p>
            {isCustomer && <LinkBtn href="/dashboard/search" size="sm">{tBookings("findWelper")}</LinkBtn>}
          </>
        ) : deadline ? (
          <p className="nx-booking-detail-p">{t(isWelper ? "expiry.welper" : "expiry.customer", { when: deadline })}</p>
        ) : isCustomer && booking.status === "pending" ? (
          <p className="nx-muted nx-booking-detail-p">
            {t("pendingWhatNext", {
              name: welperProfile?.firstName?.trim() || customerDetail.yourWelper,
            })}
          </p>
        ) : null}
        {isCustomer && booking.status === "pending" && seenAt ? (
          <p className="nx-booking-detail-p nx-booking-detail-seen">
            <Eye size={16} aria-hidden />
            {t("seenBy", {
              name: welperProfile?.firstName?.trim() || customerDetail.yourWelper,
              when: seenAt,
            })}
          </p>
        ) : null}
        {booking.cancellationReason ? (
          <p className="nx-muted nx-booking-detail-p nx-booking-detail-note">
            {booking.cancellationSource === "payment_authorization_deadline"
              ? t("cancelledCardNotConfirmed")
              : t("reason", { reason: booking.cancellationReason })}
          </p>
        ) : null}
        {booking.declineReason ? (
          <p className="nx-muted nx-booking-detail-p nx-booking-detail-note">
            {t("reason", { reason: booking.declineReason })}
          </p>
        ) : null}
        {booking.status === "disputed" && callout !== "dispute" ? (
          <p className="nx-muted nx-booking-detail-p">{welperDetail.disputeBlocked}</p>
        ) : null}
        {isWelper && booking.status === "payment_released" ? (
          <p className="nx-muted nx-booking-detail-p">{welperDetail.paymentReleasedPayoutNote}</p>
        ) : null}
        {canDispute && hasDispute && bookingDispute ? (
          <div className="nx-row nx-gap-2">
            <span className="nx-muted">{welperDetail.reportInProgress}</span>
            <DisputeStatusPill status={bookingDispute.status} />
          </div>
        ) : null}
      </div>

      {booking.reschedule && <Reschedule key={booking.id} booking={booking} move={booking.reschedule} />}

      {canMessage || showMoreActions ? (
        <div className="nx-row nx-gap-2 nx-booking-detail-btns">
          {canMessage ? (
            <LinkBtn href={`/dashboard/messages/${bookingId}`} variant="secondary">
              <MessageCircle size={16} aria-hidden />
              {isWelper ? welperDetail.messageCustomer : customerDetail.messageWelper}
            </LinkBtn>
          ) : null}
          {showMoreActions ? (
            <Menu
              onCloseAutoFocus={runMenuAction}
              trigger={
                <Btn variant="secondary">
                  {t("moreActions")}
                  <ChevronDown size={16} aria-hidden />
                </Btn>
              }
            >
              {reviewInMenu ? (
                <MenuItem onSelect={() => queueMenuAction(openNewReviewDialog)}>
                  {isWelper ? welperDetail.reviewCustomer : customerDetail.reviewWelper}
                </MenuItem>
              ) : null}
              {showCancelActions ? (
                <MenuItem onSelect={() => queueMenuAction(() => setConfirmKind("modify"))}>
                  {welperBookings.confirm.modifyTitle}
                </MenuItem>
              ) : null}
              {canReportProblem ? (
                <MenuItem onSelect={() => queueMenuAction(() => setDisputeDialogOpen(true))}>
                  {welperDetail.reportProblem}
                </MenuItem>
              ) : null}
              {showCancelActions ? (
                <>
                  <MenuSeparator />
                  <MenuItem
                    tone="danger"
                    disabled={cancelMutation.isPending}
                    onSelect={() => queueMenuAction(openCancelDialog)}
                  >
                    {welperBookings.cancelBooking}
                  </MenuItem>
                </>
              ) : null}
            </Menu>
          ) : null}
        </div>
      ) : null}

      {callout === "payout" ? (
        <Callout
          tone="amber"
          role="alert"
          action={
            <LinkBtn href="/dashboard/profile?tab=payout" size="sm">
              {welperBookings.payoutRequiredCta}
            </LinkBtn>
          }
        >
          {welperBookings.payoutRequired}
        </Callout>
      ) : callout === "error" ? (
        <Callout tone="red" role="alert">
          {mutationError}
        </Callout>
      ) : callout === "dispute" ? (
        <Callout tone="amber">{welperDetail.disputeBlocked}</Callout>
      ) : null}

      {/* The one thing to do next. */}
      {nextStep === "welper" ? (
        <Section
          className={
            showCheckIn && !canCheckIn
              ? "nx-booking-detail-action nx-booking-detail-action-quiet"
              : "nx-booking-detail-action"
          }
          title={
            showCheckIn
              ? t("step.checkInTitle")
              : welperCanCheckOut
                ? t("step.checkOutTitle")
                : t("step.requestTitle")
          }
        >
          <p id="check-in-availability-hint" className="nx-muted nx-booking-detail-p">
            {showCheckIn
              ? checkInHint
              : welperCanCheckOut
                ? t("step.checkOutHint")
                : t("step.requestHint")}
          </p>
          {welperCanAccept ? <RequestAmount booking={booking} /> : null}
          <div className="nx-row nx-gap-2 nx-booking-detail-btns">
            {welperCanAccept ? (
              <Btn onClick={() => setConfirmKind("accept")} disabled={acceptMutation.isPending}>
                {welperDetail.acceptBooking}
              </Btn>
            ) : null}
            {showCheckIn ? (
              <Btn
                variant={canCheckIn ? "primary" : "secondary"}
                onClick={() => {
                  if (canCheckIn) setConfirmKind("check-in");
                }}
                disabled={!canCheckIn || checkInMutation.isPending}
                aria-describedby="check-in-availability-hint"
              >
                {welperDetail.checkIn}
              </Btn>
            ) : null}
            {welperCanCheckOut ? (
              <Btn
                onClick={() => {
                  setMutationError(null);
                  setReceiptDialogOpen(true);
                }}
                disabled={submitReceiptMutation.isPending}
              >
                {welperDetail.checkOut}
              </Btn>
            ) : null}
            {welperCanDecline ? (
              <Btn
                variant="danger"
                onClick={() => setConfirmKind("decline")}
                disabled={declineMutation.isPending}
              >
                {welperBookings.decline}
              </Btn>
            ) : null}
          </div>
        </Section>
      ) : nextStep === "payment" ? (
        paymentCard
      ) : nextStep === "review" ? (
        <Section
          className="nx-booking-detail-action"
          title={t("step.reviewTitle")}
          gap={4}
          right={
            <Btn onClick={openNewReviewDialog}>
              {isWelper ? welperDetail.reviewCustomer : customerDetail.reviewWelper}
            </Btn>
          }
        >
          <p id={inlineStarsLabelId} className="nx-muted nx-booking-detail-p">
            {isWelper
              ? welperDetail.reviewDialog.newDescription
              : customerDetail.reviewDialog.newDescription}
          </p>
          <StarsInput
            value={presetRating}
            onChange={(value) => {
              setPresetRating(value);
              openNewReviewDialog();
            }}
            labelledBy={inlineStarsLabelId}
            starLabel={(count) =>
              count > 1
                ? welperDetail.ratingForm.starAriaPlural(count)
                : welperDetail.ratingForm.starAria(count)
            }
          />
        </Section>
      ) : null}

      {booking.seriesId ? (
        <SeriesCard
          seriesId={booking.seriesId}
          bookingId={booking.id}
          bookingStatus={booking.status}
          isWelper={isWelper}
          otherName={isWelper ? customerName : welperProfile?.firstName?.trim() || customerDetail.yourWelper}
          onSkipVisit={showCancelActions && booking.status === "accepted" ? openCancelDialog : undefined}
        />
      ) : null}

      <Columns
        main={
          <>
            {isWelper || addressLine || bookingAnswerRows.length > 0 || booking.notes ? (
              <Card aria-labelledby="booking-details-title">
                <h2
                  id="booking-details-title"
                  className="nx-h2"
                  style={{ padding: "20px 20px 4px" }}
                >
                  {t("detailsTitle")}
                </h2>
                <dl className="nx-booking-detail-dl">
                  {isWelper && (
                    <>
                      <div className="nx-booking-detail-dl-row">
                        <dt>{t("service")}</dt>
                        <dd>{serviceTitle}</dd>
                      </div>
                      <div className="nx-booking-detail-dl-row">
                        <dt>{t("when")}</dt>
                        <dd>{whenLine}</dd>
                      </div>
                    </>
                  )}
                  {addressLine ? (
                    <div className="nx-booking-detail-dl-row">
                      <dt>{customerDetail.serviceAddress}</dt>
                      <dd>
                        {addressLine}
                        {isWelper && isTravelStatus(booking.status) ? (
                          <a
                            className="nx-link nx-booking-detail-directions"
                            href={directionsUrl(directionsDestination(booking.address) ?? addressLine)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {t("getDirections")}
                            <span className="nx-sr">{` ${t("opensInNewTab")}`}</span>
                          </a>
                        ) : null}
                      </dd>
                    </div>
                  ) : null}
                  {bookingAnswerRows.map((row) => (
                    <div key={row.key} className="nx-booking-detail-dl-row">
                      <dt>{row.label}</dt>
                      <dd>{row.displayValue}</dd>
                    </div>
                  ))}
                  {booking.notes ? (
                    <div className="nx-booking-detail-dl-row">
                      <dt>{welperDetail.notesTitle}</dt>
                      <dd>{booking.notes}</dd>
                    </div>
                  ) : null}
                </dl>
              </Card>
            ) : null}

            {showExistingReview && bookingReview ? (
              <Section
                title={welperDetail.yourReview}
                right={
                  <Btn variant="secondary" size="sm" onClick={openEditReviewDialog}>
                    {welperDetail.editReview}
                  </Btn>
                }
              >
                <p className="nx-strong nx-booking-detail-p">
                  {welperDetail.reviewRating(bookingReview.rating)}
                </p>
                {bookingReview.comment?.trim() ? (
                  <p
                    className="nx-booking-detail-p"
                    style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}
                  >
                    {bookingReview.comment.trim()}
                  </p>
                ) : null}
              </Section>
            ) : null}

            <div className="nx-col nx-gap-4">
              <h2 className="nx-booking-detail-more-heading">
                <button
                  type="button"
                  className="nx-booking-detail-more-toggle"
                  aria-expanded={moreOpen}
                  aria-controls={moreDetailsId}
                  onClick={() => setMoreOpenChoice(!moreOpen)}
                >
                  {t("moreDetails")}
                  <ChevronDown size={18} aria-hidden className="nx-booking-detail-chevron" />
                </button>
              </h2>
              <div id={moreDetailsId} hidden={!moreOpen} className="nx-booking-detail-more">
                {!isCustomer && receiptCard}

                {nextStep === "payment" ? null : paymentCard}

                <Section title={welperDetail.pricingTitle}>
                  {booking.durationMinutes != null ? (
                    <KeyValue
                      label={welperDetail.durationLabel}
                      value={welperDetail.formatDuration(booking.durationMinutes)}
                    />
                  ) : null}
                  {formattedRate ? (
                    <KeyValue
                      label={welperDetail.hourlyRate}
                      value={welperDetail.ratePerHour(formattedRate)}
                    />
                  ) : null}
                  {formattedTotal ? (
                    <>
                      <Divider />
                      <KeyValue big label={priceLabel} value={formattedTotal} />
                    </>
                  ) : null}
                  {isWelper && typeof booking.welperEarningsCents === "number" ? (
                    <KeyValue
                      label={t("youEarn")}
                      value={welperDetail.formatCurrency(booking.welperEarningsCents / 100)}
                    />
                  ) : isWelper && typeof booking.welperEstimatedEarningsCents === "number" ? (
                    <KeyValue
                      label={t("estEarn")}
                      value={welperDetail.formatCurrency(booking.welperEstimatedEarningsCents / 100)}
                    />
                  ) : null}
                </Section>

                <PromoDetails booking={booking} />

                <BookingTimeline
                  events={timelineEvents}
                  label={welperDetail.timeline}
                  stepLabel={timelineLabel}
                  locale={dateLocale}
                />

                <p className="nx-small nx-booking-detail-p">{t("reference", { id: shortId })}</p>
              </div>
            </div>
          </>
        }
        side={
          isWelper ? (
            <Section
              title={welperDetail.customer}
              gap={14}
              right={<UserSafetyMenu userId={booking.customerId} name={customerName} bookingId={booking.id} />}
            >
              <button
                type="button"
                className="nx-booking-detail-person"
                aria-label={customerPreviewLabels.viewCustomerAria}
                onClick={() => {
                  setPreviewCustomerFallback({
                    name: customerName,
                    photoUrl: customerDisplayPhotoUrl,
                  });
                  setPreviewCustomerId(booking.customerId);
                }}
              >
                <Avatar
                  src={customerDisplayPhotoUrl}
                  name={customerDisplayFirstName}
                  size={44}
                  tone="cream"
                />
                <span className="nx-booking-detail-person-name">{customerName}</span>
              </button>
            </Section>
          ) : (
            <Section
              title={welperDetail.welper}
              gap={14}
              right={<UserSafetyMenu userId={booking.welperId} name={welperName} bookingId={booking.id} />}
            >
              <div className="nx-booking-detail-person">
                <Avatar src={welperProfile?.profilePhotoUrl} name={welperDisplayName} size={44} />
                <span className="nx-booking-detail-person-name">{welperName}</span>
              </div>
              {bookingAllowsReview && isOwnCustomer ? (
                <LinkBtn
                  href={`/dashboard/booking/new?welperId=${encodeURIComponent(booking.welperId)}`}
                  block
                >
                  {t("bookAgain")}
                </LinkBtn>
              ) : null}
            </Section>
          )
        }
      />

      {/* Check-out / service receipt (welper) */}
      <ReceiptDialog
        open={receiptDialogOpen}
        onClose={() => setReceiptDialogOpen(false)}
        booking={booking}
        enabled={isWelper && actions.includes("check-out")}
        submitting={submitReceiptMutation.isPending}
        onSubmit={(params) => {
          setMutationError(null);
          submitReceiptMutation.mutate(
            { bookingId, params },
            {
              onSuccess: (res) => {
                setReceiptDialogOpen(false);
                setMutationError(
                  res.deltaPayment?.requiresAction ? welperDetail.receiptDialog.extraAuth : null,
                );
              },
              onError: (err) =>
                setMutationError(
                  err instanceof Error ? err.message : welperDetail.receiptDialog.failed,
                ),
            },
          );
        }}
      />

      {/* Review */}
      <ReviewDialog
        key={bookingReview?.id ?? `new-review-${presetRating}`}
        open={reviewDialogOpen}
        onClose={closeReviewDialog}
        title={
          bookingReview
            ? isWelper
              ? welperDetail.reviewDialog.editTitle
              : customerDetail.reviewDialog.editTitle
            : reviewTarget === "customer"
              ? welperDetail.reviewDialog.newTitle
              : customerDetail.reviewDialog.newTitle
        }
        description={
          <>
            <JobContext booking={booking} welper={isWelper} />
            {bookingReview
              ? isWelper
                ? welperDetail.reviewDialog.editDescription
                : customerDetail.reviewDialog.editDescription
              : reviewTarget === "customer"
                ? welperDetail.reviewDialog.newDescription
                : customerDetail.reviewDialog.newDescription}
          </>
        }
        labels={welperDetail.ratingForm}
        defaultValues={
          bookingReview
            ? { rating: bookingReview.rating, comment: bookingReview.comment ?? "" }
            : presetRating > 0
              ? { rating: presetRating }
              : undefined
        }
        submitLabel={
          bookingReview
            ? isWelper
              ? welperDetail.reviewDialog.saveChanges
              : customerDetail.reviewDialog.saveChanges
            : undefined
        }
        cancelLabel={
          bookingReview
            ? commonLabels.cancel
            : isWelper
              ? welperDetail.reviewDialog.skip
              : customerDetail.reviewDialog.skip
        }
        pending={reviewMutationPending}
        error={reviewMutationError}
        onSubmit={async (values) => {
          const payload = {
            rating: values.rating,
            comment: values.comment?.trim() || undefined,
          };
          try {
            if (bookingReview) {
              await updateReviewMutation.mutateAsync(payload);
            } else {
              await createReviewMutation.mutateAsync(payload);
            }
          } catch {
            // The mutation's error is shown in the dialog.
            return;
          }
          closeReviewDialog();
        }}
      />

      {/* Report a problem */}
      <ReportDialog
        open={disputeDialogOpen}
        onClose={() => setDisputeDialogOpen(false)}
        title={welperDetail.dispute.title}
        description={welperDetail.dispute.description}
        labels={welperDetail.disputeForm}
        categoryLabels={isWelper ? welperDetail.dispute.categories : disputeFormCategories}
        cancelLabel={commonLabels.cancel}
        pending={createDisputeMutation.isPending}
        uploadEvidence={uploadDisputeEvidence}
        error={
          createDisputeMutation.error instanceof Error ? createDisputeMutation.error.message : undefined
        }
        onSubmit={async (values) => {
          try {
            await createDisputeMutation.mutateAsync({
              subject: values.subject,
              category: values.category,
              description: values.description || undefined,
              evidence: values.evidence.length > 0 ? values.evidence : undefined,
            });
          } catch {
            // The mutation's error is shown in the dialog.
            return;
          }
          setDisputeDialogOpen(false);
        }}
      />

      {activeConfirm ? (
        <ConfirmDialog
          open={confirmKind != null}
          onOpenChange={(open) => {
            if (!open && !activeConfirm.pending) setConfirmKind(null);
          }}
          title={activeConfirm.title}
          description={
            <>
              <JobContext booking={booking} welper={isWelper} />
              {activeConfirm.description}
            </>
          }
          confirmLabel={activeConfirm.confirmLabel}
          cancelLabel={activeConfirm.cancelLabel}
          variant={activeConfirm.variant}
          pending={activeConfirm.pending}
          reasonField={activeConfirm.reasonField}
          onConfirm={activeConfirm.onConfirm}
        />
      ) : null}

      {isWelper ? (
        <CustomerPreviewDialog
          customerId={previewCustomerId}
          open={previewCustomerId !== null}
          onOpenChange={(open) => {
            if (!open) {
              setPreviewCustomerId(null);
              setPreviewCustomerFallback(null);
            }
          }}
          fallbackName={previewCustomerFallback?.name}
          fallbackPhotoUrl={previewCustomerFallback?.photoUrl}
        />
      ) : null}
    </Page>
  );
}
