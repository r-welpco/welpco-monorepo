"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ActionConfirmDialog } from "@welpco/ui";
import { cadLocale, formatCadFromCents, parseDateOnly } from "@welpco/domain";

import {
  Avatar,
  Badge,
  Btn,
  Callout,
  Card,
  Columns,
  ErrorState,
  LinkBtn,
  Skeleton,
  TextLink,
} from "@/components/next/ui";
import { WelperSetupChecklist } from "@/components/features/dashboard/welper-setup-checklist";
import { ApiClientError } from "@/lib/api/client";
import { useAcceptBooking, useDeclineBooking } from "@/lib/hooks/use-bookings";
import { useWelperEarnings } from "@/lib/hooks/use-payouts";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { useWelperBookingsLabels } from "@/lib/i18n/use-dashboard-labels";
import type { BookingItem } from "@/lib/services/booking-service";
import { bookingStatusTone, useBookingStatusText } from "@/components/next/lib/booking-status";

import {
  HomeGroup,
  HomeNotifications,
  NumbersSection,
  QuickLinks,
  byScheduledAsc,
  formatBookingAddress,
  formatLongDate,
  formatTimeRange,
  isScheduledToday,
  parseScheduledDate,
  useServiceLabel,
  type HomeBookingsState,
  type HomeNumbers,
} from "./home-parts";

const VISIBLE_REQUESTS = 5;

interface WelperQuickActionLabels {
  title: string;
  viewJobs: string;
  setAvailability: string;
  openMessages: string;
  shareProfile: string;
}

interface PendingConfirm {
  kind: "accept" | "decline";
  bookingId: string;
}

export function WelperHome({
  showChecklist,
  hideExtras,
  bookings,
  numbers,
  quickActions,
}: {
  showChecklist: boolean;
  /** Go-live setup is not done: show only the checklist, as the classic home does. */
  hideExtras: boolean;
  bookings: HomeBookingsState;
  numbers: HomeNumbers;
  quickActions: WelperQuickActionLabels;
}) {
  const t = useTranslations("next.home");

  if (hideExtras) {
    return showChecklist ? <WelperSetupChecklist variant="full" /> : null;
  }

  return (
    <Columns
      main={
        <>
          <PendingRequests state={bookings} viewAllLabel={quickActions.viewJobs} />
          <TodayJobs state={bookings} />
          {showChecklist ? <WelperSetupChecklist variant="full" /> : null}
          <HomeNotifications />
        </>
      }
      side={
        <>
          <NextPayoutCard />
          <NumbersSection {...numbers} />
          <QuickLinks
            title={quickActions.title}
            links={[
              { href: "/dashboard/bookings", label: quickActions.viewJobs },
              { href: "/dashboard/profile?tab=availability", label: quickActions.setAvailability },
              { href: "/dashboard/messages", label: quickActions.openMessages },
              { href: "/dashboard/share", label: quickActions.shareProfile },
              { href: "/dashboard/earnings", label: t("links.earnings") },
            ]}
          />
        </>
      }
    />
  );
}

/* ---------- next payout ---------- */

/**
 * What is on its way to the bank, and when. Opens the earnings screen.
 * Quiet by design: nothing while loading, on error, or with nothing to pay.
 */
function NextPayoutCard() {
  const t = useTranslations("next.earnings");
  const locale = useLocale();
  const summary = useWelperEarnings().data?.pages[0]?.summary;
  if (!summary) return null;

  // The dated payout when there is one, else whatever is still on the way.
  const next = summary.nextPayoutCents > 0;
  const cents = next ? summary.nextPayoutCents : summary.upcomingCents;
  if (cents <= 0) return null;

  const date = next ? parseDateOnly(summary.nextPayoutDate) : null;
  const note = date
    ? t("expectedOn", {
        date: new Intl.DateTimeFormat(cadLocale(locale), {
          weekday: "long",
          month: "long",
          day: "numeric",
        }).format(date),
      })
    : t("onTheWay");

  return (
    <Link href="/dashboard/earnings" className="nx-home-payout">
      <span className="nx-home-payout-label">{t("nextPayout")}</span>
      <span className="nx-home-payout-amount">{formatCadFromCents(cents, locale)}</span>
      <span className="nx-home-payout-note">{note}</span>
    </Link>
  );
}

/** "House cleaning for Sam" with graceful fallbacks when a part is missing. */
function useJobTitle(): (booking: BookingItem) => string {
  const t = useTranslations("next.home.booking");
  const labels = useWelperBookingsLabels();
  const serviceLabel = useServiceLabel();
  return (booking) => {
    const customer = booking.customerFirstName?.trim() || labels.customerFallback;
    const service = serviceLabel(booking.offeringLabel);
    return service ? t("serviceFor", { service, customer }) : t("jobFor", { customer });
  };
}

/* ---------- pending requests ---------- */

function PendingRequests({
  state,
  viewAllLabel,
}: {
  state: HomeBookingsState;
  viewAllLabel: string;
}) {
  const t = useTranslations("next.home.requests");
  const tCommon = useTranslations("next.shell.common");
  const labels = useWelperBookingsLabels();
  const dateLocale = useDateFnsLocale();
  const jobTitle = useJobTitle();
  const acceptMutation = useAcceptBooking();
  const declineMutation = useDeclineBooking();

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  // Accepting needs a completed payout account; the BFF answers with a stable code.
  const [payoutRequired, setPayoutRequired] = useState(false);
  const [result, setResult] = useState<"accepted" | "declined" | null>(null);

  const requests = useMemo(
    () => state.bookings.filter((booking) => booking.status === "pending").sort(byScheduledAsc),
    [state.bookings],
  );
  const visible = requests.slice(0, VISIBLE_REQUESTS);
  const hiddenCount = requests.length - visible.length;

  const openConfirm = (kind: PendingConfirm["kind"], bookingId: string) => {
    setMutationError(null);
    setResult(null);
    setPendingConfirm({ kind, bookingId });
  };

  const runAccept = (bookingId: string) => {
    setPayoutRequired(false);
    acceptMutation.mutate(bookingId, {
      onSuccess: () => {
        setPendingConfirm(null);
        setResult("accepted");
      },
      onError: (err) => {
        if (err instanceof ApiClientError && err.code === "PAYOUT_ACCOUNT_REQUIRED") {
          setPayoutRequired(true);
        } else {
          setMutationError(err instanceof Error ? err.message : labels.acceptFailed);
        }
        setPendingConfirm(null);
      },
    });
  };

  const runDecline = (bookingId: string, reason?: string) => {
    declineMutation.mutate(
      { bookingId, reason: reason || undefined },
      {
        onSuccess: () => {
          setPendingConfirm(null);
          setResult("declined");
        },
        onError: (err) => {
          setMutationError(err instanceof Error ? err.message : labels.declineFailed);
          setPendingConfirm(null);
        },
      },
    );
  };

  return (
    <HomeGroup
      title={t("title")}
      right={<TextLink href="/dashboard/bookings">{viewAllLabel}</TextLink>}
    >
      {payoutRequired ? (
        <Callout
          tone="amber"
          role="alert"
          action={
            <LinkBtn href="/dashboard/profile?tab=payout" size="sm">
              {labels.payoutRequiredCta}
            </LinkBtn>
          }
        >
          {labels.payoutRequired}
        </Callout>
      ) : null}
      {mutationError ? (
        <Callout tone="red" role="alert">
          {mutationError}
        </Callout>
      ) : null}
      {result ? (
        <Callout tone={result === "accepted" ? "green" : "gray"} role="status">
          {result === "accepted" ? t("accepted") : t("declined")}
        </Callout>
      ) : null}

      {state.loading ? (
        <Card as="div" className="nx-home-card" aria-label={tCommon("loading")}>
          <Skeleton width={48} height={48} style={{ borderRadius: 999, flexShrink: 0 }} />
          <span className="nx-home-card-text">
            <Skeleton width="55%" height={20} />
            <Skeleton width="80%" height={16} />
          </span>
        </Card>
      ) : state.error ? (
        <ErrorState
          message={tCommon("loadError")}
          retryLabel={tCommon("retry")}
          onRetry={state.retry}
        />
      ) : visible.length === 0 ? (
        <Card as="div" className="nx-home-card">
          <span className="nx-home-card-text">
            <span className="nx-strong">{t("emptyTitle")}</span>
            <span className="nx-muted">{t("emptyDescription")}</span>
          </span>
        </Card>
      ) : (
        <ul className="nx-home-plain-list nx-home-stack">
          {visible.map((booking) => {
            const title = jobTitle(booking);
            const customer = booking.customerFirstName?.trim() || labels.customerFallback;
            const date = parseScheduledDate(booking.scheduledDate);
            const when = [date ? formatLongDate(date, dateLocale) : null, formatTimeRange(booking)]
              .filter(Boolean)
              .join(" · ");
            const where = formatBookingAddress(booking.address);
            const canAccept = booking.availableActions?.includes("accept") ?? false;
            const canDecline = booking.availableActions?.includes("decline") ?? false;
            return (
              <li key={booking.id}>
                <Card as="article" className="nx-home-request">
                  <div className="nx-home-request-top">
                    <Avatar src={booking.customerPhotoUrl} name={customer} size={48} tone="cream" />
                    <div className="nx-home-card-text">
                      <h3 className="nx-h3 nx-home-h3">{title}</h3>
                      {when ? <span className="nx-muted">{when}</span> : null}
                      {where ? <span className="nx-muted">{where}</span> : null}
                      {booking.durationMinutes != null && booking.durationMinutes > 0 ? (
                        <span className="nx-muted">
                          {labels.formatDuration(booking.durationMinutes)}
                        </span>
                      ) : null}
                    </div>
                    {booking.totalPrice != null ? (
                      <div className="nx-home-total">
                        <span className="nx-home-total-value">
                          {labels.formatCurrency(booking.totalPrice)}
                        </span>
                        <span className="nx-small">{t("total")}</span>
                      </div>
                    ) : null}
                  </div>
                  <div className="nx-row nx-gap-2">
                    {canAccept ? (
                      <Btn
                        className="nx-home-grow-btn"
                        aria-label={t("acceptAria", { title })}
                        disabled={acceptMutation.isPending}
                        onClick={() => openConfirm("accept", booking.id)}
                      >
                        {labels.accept}
                      </Btn>
                    ) : null}
                    {canDecline ? (
                      <Btn
                        variant="secondary"
                        className="nx-home-grow-btn"
                        aria-label={t("declineAria", { title })}
                        disabled={declineMutation.isPending}
                        onClick={() => openConfirm("decline", booking.id)}
                      >
                        {labels.decline}
                      </Btn>
                    ) : null}
                    <LinkBtn
                      href={`/dashboard/bookings/${booking.id}`}
                      variant="secondary"
                      aria-label={t("detailsAria", { title })}
                    >
                      {labels.viewDetails}
                    </LinkBtn>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {hiddenCount > 0 ? (
        <p className="nx-muted" style={{ margin: 0 }}>
          {t("more", { count: hiddenCount })}
        </p>
      ) : null}

      {/* Same confirmation dialogs as the bookings list. */}
      {pendingConfirm?.kind === "accept" ? (
        <ActionConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open && !acceptMutation.isPending) setPendingConfirm(null);
          }}
          title={labels.confirm.acceptTitle}
          description={labels.confirm.acceptDescription}
          confirmLabel={labels.confirm.acceptConfirm}
          cancelLabel={labels.confirm.acceptCancel}
          variant="primary"
          pending={acceptMutation.isPending}
          onConfirm={() => runAccept(pendingConfirm.bookingId)}
        />
      ) : null}
      {pendingConfirm?.kind === "decline" ? (
        <ActionConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open && !declineMutation.isPending) setPendingConfirm(null);
          }}
          title={labels.confirm.declineTitle}
          description={labels.confirm.declineDescription}
          confirmLabel={labels.confirm.declineConfirm}
          cancelLabel={labels.confirm.declineCancel}
          variant="danger"
          pending={declineMutation.isPending}
          reasonField={{
            label: labels.confirm.declineReasonLabel,
            placeholder: labels.confirm.declineReasonPlaceholder,
          }}
          onConfirm={(reason) => runDecline(pendingConfirm.bookingId, reason)}
        />
      ) : null}
    </HomeGroup>
  );
}

/* ---------- today ---------- */

function TodayJobs({ state }: { state: HomeBookingsState }) {
  const t = useTranslations("next.home.today");
  const tHome = useTranslations("next.home");
  const statusText = useBookingStatusText();
  const jobTitle = useJobTitle();

  // Accepted jobs scheduled today, plus anything already checked in.
  const jobs = useMemo(
    () =>
      state.bookings
        .filter(
          (booking) =>
            booking.status === "in_progress" ||
            (booking.status === "accepted" && isScheduledToday(booking)),
        )
        .sort(byScheduledAsc),
    [state.bookings],
  );

  // Loading and error are reported once, by the requests section above.
  if (state.loading || state.error) return null;

  return (
    <HomeGroup title={t("title")}>
      {jobs.length === 0 ? (
        <Card as="div" className="nx-home-card">
          <span className="nx-home-card-text">
            <span className="nx-strong">{t("emptyTitle")}</span>
            <span className="nx-muted">{t("emptyDescription")}</span>
          </span>
          <LinkBtn href="/dashboard/marketplace" variant="tint">
            {t("emptyAction")}
          </LinkBtn>
        </Card>
      ) : (
        <ul className="nx-home-plain-list nx-home-stack">
          {jobs.map((booking) => {
            const title = jobTitle(booking);
            const details = [formatTimeRange(booking), formatBookingAddress(booking.address)]
              .filter(Boolean)
              .join(" · ");
            return (
              <li key={booking.id}>
                <Card as="article" className="nx-home-card">
                  <span className="nx-home-datebox nx-home-datebox-green" aria-hidden>
                    <span className="nx-home-datebox-time">
                      {booking.scheduledStartTime ?? "–"}
                    </span>
                  </span>
                  <div className="nx-home-card-text">
                    <div className="nx-row nx-gap-2">
                      <h3 className="nx-h3 nx-home-h3">{title}</h3>
                      <Badge tone={bookingStatusTone(booking.status)}>
                        {statusText(booking.status, true)}
                      </Badge>
                    </div>
                    {details ? <span className="nx-muted">{details}</span> : null}
                  </div>
                  <div className="nx-row nx-gap-2 nx-home-card-actions">
                    <LinkBtn
                      href={`/dashboard/messages/${booking.id}`}
                      variant="secondary"
                      aria-label={tHome("comingUp.messageAria", { title })}
                    >
                      {tHome("comingUp.message")}
                    </LinkBtn>
                    <LinkBtn
                      href={`/dashboard/bookings/${booking.id}`}
                      aria-label={t("openJobAria", { title })}
                    >
                      {t("openJob")}
                    </LinkBtn>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </HomeGroup>
  );
}
