"use client";

import { errorText } from "@/lib/api/error-text";
import { formatClock } from "@/components/next/lib/clock";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useNow, useTranslations } from "next-intl";
import { JobContext } from "@/components/next/ui/job-context";
import { ConfirmDialog } from "@/components/next/ui/dialog";
import { bookingWindowEnded, cadLocale, formatCadFromCents, openVisitSections, parseDateOnly, requestStarted } from "@welpco/domain";

import { format } from "date-fns";

import {
  Badge,
  Avatar,
  Btn,
  Callout,
  Columns,
  ErrorState,
  LinkBtn,
  TextLink,
  Section,
} from "@/components/next/ui";
import { ApiClientError } from "@/lib/api/client";
import { useAcceptBooking, useDeclineBooking } from "@/lib/hooks/use-bookings";
import { useWelperEarnings } from "@/lib/hooks/use-payouts";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { useWelperBookingsLabels } from "@/lib/i18n/use-dashboard-labels";
import type { BookingItem } from "@/lib/services/booking-service";

import { WelperSetup } from "./setup-path";
import {
  BookingRow,
  FocusCard,
  FocusSkeleton,
  HomeGroup,
  HomeNotifications,
  HomeRows,
  NumbersSection,
  UnreadMessagesCard,
  QuickLinks,
  byScheduledAsc,
  formatBookingAddress,
  formatLongDate,
  formatShortDate,
  formatWeekday,
  formatTimeRange,
  isScheduledAfterToday,
  isScheduledToday,
  parseScheduledDate,
  relativeFromNow,
  scheduledStart,
  useServiceLabel,
  type HomeBookingsState,
  type HomeNumbers,
} from "./home-parts";

const VISIBLE_REQUESTS = 5;
const VISIBLE_UPCOMING = 3;
/** Anchor the focus card jumps to. */
const REQUESTS_ID = "nx-home-requests";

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
  const now = useNow({ updateInterval: 30_000 }).getTime();
  const situation = useMemo(() => readSituation(bookings.bookings, now), [bookings.bookings, now]);

  if (hideExtras) {
    return showChecklist ? <WelperSetup /> : null;
  }

  const ready = !bookings.loading && !bookings.error;
  // The focus card already shows one job; the lists below carry the others.
  const scheduleRest = situation.today.filter((booking) => booking.id !== situation.focus?.id);
  const upcomingRest = situation.upcoming.filter((booking) => booking.id !== situation.focus?.id);
  // With nothing on today, the requests are the first thing to deal with.
  const requestsFirst = ready && situation.focusKind === "requests";

  return (
    <Columns
      main={
        <>
          <WelperFocus state={bookings} situation={situation} quickActions={quickActions} />
          {requestsFirst ? (
            <PendingRequests state={bookings} requests={situation.pending} now={now} viewAllLabel={quickActions.viewJobs} lead />
          ) : null}
          {ready && scheduleRest.length > 0 ? <TodaySchedule jobs={scheduleRest} /> : null}
          {requestsFirst ? null : <PendingRequests state={bookings} requests={situation.pending} now={now} viewAllLabel={quickActions.viewJobs} />}
          {ready && upcomingRest.length > 0 ? (
            <UpcomingJobs jobs={upcomingRest} viewAllLabel={quickActions.viewJobs} />
          ) : null}
          <div className="nx-home-narrow-only"><NextPayoutCard /></div>
          {/* Hides itself once payout and the background check are done. */}
          <WelperSetup />
          <HomeNotifications />
        </>
      }
      side={
        <>
          <div className="nx-home-wide-only">
            <NextPayoutCard />
          </div>
          <UnreadMessagesCard />
          {ready ? <WeekCard bookings={bookings.bookings} /> : null}
          <NumbersSection {...numbers} />
          <QuickLinks
            title={quickActions.title}
            links={[
              { href: "/dashboard/profile?tab=availability", label: quickActions.setAvailability },
              { href: "/dashboard/share", label: quickActions.shareProfile },
            ]}
          />
        </>
      }
    />
  );
}

/* ---------- what is going on ---------- */

interface WelperSituation {
  /** The job the focus card is about: under way, else the next one today. */
  focus: BookingItem | null;
  focusKind: "live" | "today" | "requests" | "upcoming" | "free";
  /** Under way or accepted for today, in time order. */
  today: BookingItem[];
  pending: BookingItem[];
  /** Accepted jobs on later days. */
  upcoming: BookingItem[];
}

function readSituation(bookings: BookingItem[], now: number): WelperSituation {
  const live = bookings.filter((booking) => booking.status === "in_progress").sort(byScheduledAsc);
  const acceptedToday = bookings
    .filter((booking) => booking.status === "accepted" && isScheduledToday(booking))
    .sort(byScheduledAsc);
  const { scheduled, earlier } = openVisitSections(bookings.filter((b) => b.status === "pending"), now);
  const pending = [...scheduled, ...earlier];
  const upcoming = bookings
    .filter((booking) => booking.status === "accepted" && isScheduledAfterToday(booking))
    .sort(byScheduledAsc);
  const today = [...live, ...acceptedToday];

  // Next one still ahead today; if every start time has passed, the last one.
  const nextToday =
    acceptedToday.find((booking) => (scheduledStart(booking)?.getTime() ?? 0) >= now) ??
    acceptedToday[acceptedToday.length - 1] ??
    null;

  if (live[0]) return { focus: live[0], focusKind: "live", today, pending, upcoming };
  if (nextToday) return { focus: nextToday, focusKind: "today", today, pending, upcoming };
  if (scheduled.length > 0 || (pending.length > 0 && !upcoming.length)) return { focus: null, focusKind: "requests", today, pending, upcoming };
  if (upcoming[0]) return { focus: upcoming[0], focusKind: "upcoming", today, pending, upcoming };
  return { focus: null, focusKind: "free", today, pending, upcoming };
}

function WelperFocus({
  state,
  situation,
  quickActions,
}: {
  state: HomeBookingsState;
  situation: WelperSituation;
  quickActions: WelperQuickActionLabels;
}) {
  const t = useTranslations("next.home.focus");
  const tHome = useTranslations("next.home");
  const tCommon = useTranslations("next.shell.common");
  const locale = useLocale();
  const dateLocale = useDateFnsLocale();
  const jobTitle = useJobTitle();

  if (state.loading) return <FocusSkeleton label={tCommon("loading")} />;
  if (state.error) {
    return (
      <ErrorState
        message={tCommon("loadError")}
        retryLabel={tCommon("retry")}
        onRetry={state.retry}
      />
    );
  }

  const { focus, focusKind, today, pending } = situation;
  const requestsNote = pending.length > 0 ? t("alsoRequests", { count: pending.length }) : null;

  if (focus && (focusKind === "live" || focusKind === "today")) {
    const title = jobTitle(focus);
    const focusDate = parseScheduledDate(focus.scheduledDate);
    const othersToday = today.filter((item) => item.id !== focus.id && isScheduledToday(item)).length;
    const time = focus.scheduledStartTime ? formatClock(focus.scheduledStartTime, dateLocale) : null;
    const soon = focusKind === "today" ? relativeFromNow(scheduledStart(focus), locale) : null;
    const eyebrow =
      focusKind === "live"
        ? t("live")
        : [time ? t("todayAt", { time }) : t("today"), soon].filter(Boolean).join(" · ");
    return (
      <FocusCard
        tone="solid"
        live={focusKind === "live"}
        eyebrow={eyebrow}
        title={title}
        detail={[!isScheduledToday(focus) && focusDate ? formatShortDate(focusDate, dateLocale) : null, formatTimeRange(focus, dateLocale), formatBookingAddress(focus.address)]
          .filter(Boolean)
          .join(" · ")}
        also={[
          othersToday > 0 ? t("alsoToday", { count: othersToday }) : null,
          requestsNote,
        ].filter((item): item is string => !!item)}
        actions={[
          {
            href: `/dashboard/bookings/${focus.id}`,
            label: t("openJob"),
            ariaLabel: tHome("today.openJobAria", { title }),
          },
          {
            href: `/dashboard/messages/${focus.id}`,
            label: t("message"),
            ariaLabel: tHome("comingUp.messageAria", { title }),
          },
        ]}
      />
    );
  }

  // Requests are answered in the list right below: its heading says how many.
  if (focusKind === "requests") return null;

  if (focus && focusKind === "upcoming") {
    const title = jobTitle(focus);
    const date = parseScheduledDate(focus.scheduledDate);
    return (
      <FocusCard
        tone="plain"
        eyebrow={t("nextJob")}
        title={title}
        detail={[
          date ? formatLongDate(date, dateLocale) : null,
          formatTimeRange(focus, dateLocale),
          formatBookingAddress(focus.address),
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={[
          {
            href: `/dashboard/bookings/${focus.id}`,
            label: t("openJob"),
            ariaLabel: tHome("today.openJobAria", { title }),
          },
          {
            href: `/dashboard/messages/${focus.id}`,
            label: t("message"),
            ariaLabel: tHome("comingUp.messageAria", { title }),
          },
        ]}
      />
    );
  }

  return (
    <FocusCard
      tone="plain"
      eyebrow={t("freeEyebrow")}
      title={t("freeTitle")}
      detail={t("freeDetail")}
      actions={[
        { href: "/dashboard/marketplace", label: t("findJobs") },
        { href: "/dashboard/profile?tab=availability", label: quickActions.setAvailability },
      ]}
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
    : t("datePending");

  return (
    <Link href="/dashboard/earnings" className="nx-home-payout">
      <span className="nx-home-payout-label">{t("nextPayout")}</span>
      <span className="nx-home-payout-amount">{formatCadFromCents(cents, locale)}</span>
      <span className="nx-home-payout-note">{note}</span>
    </Link>
  );
}

/* ---------- this week against last week ---------- */

const WEEK_STATUSES = new Set(["accepted", "in_progress", "completed", "payment_released"]);

function weekTotals(bookings: BookingItem[], from: Date, to: Date) {
  let jobs = 0;
  let minutes = 0;
  let cents = 0;
  for (const booking of bookings) {
    if (!WEEK_STATUSES.has(booking.status)) continue;
    const date = parseScheduledDate(booking.scheduledDate);
    if (!date || date < from || date >= to) continue;
    jobs += 1;
    minutes += booking.durationMinutes ?? 0;
    cents += booking.welperEarningsCents ?? booking.welperEstimatedEarningsCents ?? 0;
  }
  return { jobs, minutes, cents };
}

/** Jobs, hours and earnings for the current week, with last week for comparison. */
function WeekCard({ bookings }: { bookings: BookingItem[] }) {
  const t = useTranslations("next.home.week");
  const locale = useLocale();
  const { now, last } = useMemo(() => {
    const today = new Date();
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const next = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7);
    const previous = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7);
    return {
      now: weekTotals(bookings, monday, next),
      last: weekTotals(bookings, previous, monday),
    };
  }, [bookings]);

  if (now.jobs === 0 && last.jobs === 0) return null;
  const hours = (minutes: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(minutes / 60);

  return (
    <Section title={t("title")}>
      <dl className="nx-home-week">
        <div>
          <dt className="nx-small">{t("jobs")}</dt>
          <dd>{now.jobs}</dd>
        </div>
        <div>
          <dt className="nx-small">{t("hours")}</dt>
          <dd>{hours(now.minutes)}</dd>
        </div>
        <div>
          <dt className="nx-small">{t("earnings")}</dt>
          <dd>{formatCadFromCents(now.cents, locale)}</dd>
        </div>
      </dl>
      <p className="nx-small" style={{ margin: 0 }}>
        {last.jobs > 0
          ? t("lastWeek", { count: last.jobs, amount: formatCadFromCents(last.cents, locale) })
          : t("lastWeekNone")}{" "}
        {t("note")}
      </p>
    </Section>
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
  requests,
  now,
  state,
  viewAllLabel,
  lead = false,
}: {
  requests: BookingItem[];
  now: number;
  state: HomeBookingsState;
  viewAllLabel: string;
  /** The list opens the page: its heading carries the count and the earliest date. */
  lead?: boolean;
}) {
  const t = useTranslations("next.home.requests");
  const tFocus = useTranslations("next.home.focus");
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

  const tBookings = useTranslations("next.bookings");
  const selectedRequest = requests.find((item) => item.id === pendingConfirm?.bookingId);
  const visible = requests.slice(0, VISIBLE_REQUESTS);
  const hiddenCount = requests.length - visible.length;
  const earliest = requests[0] && !bookingWindowEnded(requests[0], now) ? parseScheduledDate(requests[0].scheduledDate) : null;
  const worthCents = requests.reduce(
    (sum, booking) => sum + (booking.welperEstimatedEarningsCents ?? 0),
    0,
  );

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
          setMutationError(errorText(err, labels.acceptFailed));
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
          setMutationError(errorText(err, labels.declineFailed));
          setPendingConfirm(null);
        },
      },
    );
  };

  // The focus card reports loading and errors; a quiet list needs no empty box.
  if (state.loading || state.error) return null;
  const hasNotice = payoutRequired || !!mutationError || !!result;
  if (requests.length === 0 && !hasNotice) return null;

  return (
    <HomeGroup
      id={REQUESTS_ID}
      title={lead && requests.length > 0 ? tFocus("requestsTitle", { count: requests.length }) : t("title")}
      badge={lead && requests.length > 0 ? <Badge tone="amber">{tFocus("requestsEyebrow")}</Badge> : null}
      lead={
        lead && earliest
          ? [
              tFocus("earliest", { date: formatLongDate(earliest, dateLocale) }),
              worthCents > 0
                ? tFocus("worth", { amount: labels.formatCurrency(worthCents / 100) })
                : null,
            ]
              .filter(Boolean)
              .join(" ")
          : null
      }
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

      {visible.length > 0 ? (
        <HomeRows>
          {visible.map((booking) => {
            const title = jobTitle(booking);
            const customer = booking.customerFirstName?.trim() || labels.customerFallback;
            const date = parseScheduledDate(booking.scheduledDate);
            const details = [
              date ? formatShortDate(date, dateLocale) : null,
              formatTimeRange(booking, dateLocale),
              booking.durationMinutes != null && booking.durationMinutes > 0
                ? labels.formatDuration(booking.durationMinutes)
                : null,
              formatBookingAddress(booking.address),
              booking.seriesId ? t("repeats") : null,
            ]
              .filter(Boolean)
              .join(" · ");
            const elapsed = requestStarted(booking, now);
            const canAccept = booking.availableActions?.includes("accept") ?? false;
            const canDecline = booking.availableActions?.includes("decline") ?? false;
            return (
              <li key={booking.id} className="nx-home-row">
                <Avatar src={booking.customerPhotoUrl} name={customer} size={44} tone="cream" />
                <div className="nx-home-card-text">
                  <h3 className="nx-h3 nx-home-h3">
                    <Link
                      href={`/dashboard/bookings/${booking.id}`}
                      className="nx-home-row-link"
                      aria-label={t("detailsAria", { title })}
                    >
                      {title}
                    </Link>
                  </h3>
                  {elapsed ? <Badge tone="amber">{tBookings("elapsed")}</Badge> : null}
                  {details ? <span className="nx-muted">{details}</span> : null}
                </div>
                {typeof booking.welperEstimatedEarningsCents === "number" ? (
                  <div className="nx-home-total">
                    <span className="nx-home-total-value">
                      {labels.formatCurrency(booking.welperEstimatedEarningsCents / 100)}
                    </span>
                    <span className="nx-small">{t("estEarn")}</span>
                  </div>
                ) : booking.totalPrice != null ? (
                  <div className="nx-home-total">
                    <span className="nx-home-total-value">
                      {labels.formatCurrency(booking.totalPrice)}
                    </span>
                    <span className="nx-small">{t("total")}</span>
                  </div>
                ) : null}
                <div className="nx-row nx-gap-2 nx-home-card-actions">
                  {canDecline && !elapsed ? (
                    <Btn
                      variant="secondary"
                      size="sm"
                      aria-label={t("declineAria", { title })}
                      disabled={declineMutation.isPending}
                      onClick={() => openConfirm("decline", booking.id)}
                    >
                      {labels.decline}
                    </Btn>
                  ) : null}
                  {elapsed ? (
                    <LinkBtn size="sm" href={`/dashboard/bookings/${booking.id}`}>{labels.viewDetails}</LinkBtn>
                  ) : canAccept ? (
                    <Btn
                      size="sm"
                      aria-label={t("acceptAria", { title })}
                      disabled={acceptMutation.isPending}
                      onClick={() => openConfirm("accept", booking.id)}
                    >
                      {labels.accept}
                    </Btn>
                  ) : null}
                </div>
              </li>
            );
          })}
        </HomeRows>
      ) : null}
      {hiddenCount > 0 ? (
        <p className="nx-muted" style={{ margin: 0 }}>
          {t("more", { count: hiddenCount })}
        </p>
      ) : null}

      {/* Same confirmation dialogs as the bookings list. */}
      {pendingConfirm?.kind === "accept" ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open && !acceptMutation.isPending) setPendingConfirm(null);
          }}
          title={labels.confirm.acceptTitle}
          description={
            <>
              <JobContext booking={selectedRequest} welper />
              {labels.confirm.acceptDescription}
            </>
          }
          confirmLabel={labels.confirm.acceptConfirm}
          cancelLabel={labels.confirm.acceptCancel}
          variant="primary"
          pending={acceptMutation.isPending}
          onConfirm={() => runAccept(pendingConfirm.bookingId)}
        />
      ) : null}
      {pendingConfirm?.kind === "decline" ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open && !declineMutation.isPending) setPendingConfirm(null);
          }}
          title={labels.confirm.declineTitle}
          description={
            <>
              <JobContext booking={selectedRequest} welper />
              {labels.confirm.declineDescription}
            </>
          }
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

/* ---------- today's other jobs, and later ones ---------- */

function TodaySchedule({ jobs }: { jobs: BookingItem[] }) {
  const t = useTranslations("next.home");
  const dateLocale = useDateFnsLocale();
  const jobTitle = useJobTitle();
  return (
    <HomeGroup title={t("schedule.title")}>
      <HomeRows>
        {jobs.map((booking) => {
          const title = jobTitle(booking);
          return (
            <BookingRow
              key={booking.id}
              booking={booking}
              title={title}
              forWelper
              box={{ main: booking.scheduledStartTime ? formatClock(booking.scheduledStartTime, dateLocale) : "–", tone: "green" }}
              details={[formatTimeRange(booking, dateLocale), formatBookingAddress(booking.address)]
                .filter(Boolean)
                .join(" · ")}
              messageLabel={t("focus.message")}
              messageAria={t("comingUp.messageAria", { title })}
              openLabel={t("today.openJob")}
              openAria={t("today.openJobAria", { title })}
            />
          );
        })}
      </HomeRows>
    </HomeGroup>
  );
}

function UpcomingJobs({ jobs, viewAllLabel }: { jobs: BookingItem[]; viewAllLabel: string }) {
  const t = useTranslations("next.home");
  const dateLocale = useDateFnsLocale();
  const jobTitle = useJobTitle();
  const visible = jobs.slice(0, VISIBLE_UPCOMING);
  const hiddenCount = jobs.length - visible.length;
  return (
    <HomeGroup
      title={t("upcomingJobs.title")}
      right={<TextLink href="/dashboard/bookings">{viewAllLabel}</TextLink>}
    >
      <HomeRows>
        {visible.map((booking) => {
          const title = jobTitle(booking);
          const date = parseScheduledDate(booking.scheduledDate);
          return (
            <BookingRow
              key={booking.id}
              booking={booking}
              title={title}
              forWelper
              box={
                date
                  ? { top: format(date, "MMM", { locale: dateLocale }), main: format(date, "d") }
                  : { main: "–" }
              }
              details={[
                date ? formatWeekday(date, dateLocale) : null,
                formatTimeRange(booking, dateLocale),
                formatBookingAddress(booking.address),
              ]
                .filter(Boolean)
                .join(" · ")}
              messageLabel={t("focus.message")}
              messageAria={t("comingUp.messageAria", { title })}
              openLabel={t("today.openJob")}
              openAria={t("today.openJobAria", { title })}
            />
          );
        })}
      </HomeRows>
      {hiddenCount > 0 ? (
        <p className="nx-muted" style={{ margin: 0 }}>
          {t("upcomingJobs.more", { count: hiddenCount })}
        </p>
      ) : null}
    </HomeGroup>
  );
}
