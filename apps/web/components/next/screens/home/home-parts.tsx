"use client";

/**
 * Pieces shared by the customer and welper home screens: the "Your numbers"
 * card, quick links, the unread-notifications list and booking helpers.
 */

import { useNotificationVisits, VisitContext } from "../notifications/visit-context";
import { formatClockRange, formatDay, formatMoment, humanizeDates } from "@/components/next/lib/clock";
import { useId, useMemo, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { isSameDay, type Locale } from "date-fns";
import Link from "next/link";
import { ChevronRight, MessageCircle } from "lucide-react";

import {
  Badge,
  Card,
  ErrorState,
  LinkBtn,
  ListSection,
  ListSkeleton,
  Section,
  Skeleton,
  TextLink,
} from "@/components/next/ui";
import type { DashboardStatItem } from "@/lib/dashboard/booking-dashboard";
import { useMarkAsRead, useNotifications } from "@/lib/hooks/use-notifications";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { normalizeDashboardActionUrl } from "@/lib/i18n/dashboard-navigation";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import {
  useDashboardNotificationLabels,
  useRecentNotificationsLabels,
} from "@/lib/i18n/use-dashboard-labels";
import {
  getNotificationActionUrl,
  mapNotificationToCardProps,
} from "@/lib/notifications/notification-card-mapper";
import type { BookingItem } from "@/lib/services/booking-service";
import { useAuthStore } from "@/stores/authStore";
import { useUnreadConversationCount } from "@/lib/hooks/use-booking-chat";
import { bookingStatusTone, useBookingStatusText } from "@/components/next/lib/booking-status";

/* ---------- shared prop shapes ---------- */

export interface HomeBookingsState {
  bookings: BookingItem[];
  loading: boolean;
  error: boolean;
  retry: () => void;
}

export interface HomeNumbers {
  title: string;
  stats: DashboardStatItem[];
  loading: boolean;
  footnote?: string;
  hint?: string;
}

export interface HomeLink {
  href: string;
  label: string;
}

/* ---------- booking helpers ---------- */

/** Date-only strings are local days; anything else is an ISO timestamp. */
export function parseScheduledDate(value: string | null): Date | null {
  if (!value) return null;
  const date = value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isScheduledToday(booking: BookingItem): boolean {
  const date = parseScheduledDate(booking.scheduledDate);
  return date ? isSameDay(date, new Date()) : false;
}

/** Start of the booking as a local time, when both the day and the hour are known. */
export function scheduledStart(booking: BookingItem): Date | null {
  const date = parseScheduledDate(booking.scheduledDate);
  if (!date) return null;
  const time = booking.scheduledStartTime?.match(/^(\d{1,2}):(\d{2})/);
  if (!time) return date;
  const start = new Date(date);
  start.setHours(Number(time[1]), Number(time[2]), 0, 0);
  return start;
}

/** True for a booking on a later day than today. */
export function isScheduledAfterToday(booking: BookingItem): boolean {
  const date = parseScheduledDate(booking.scheduledDate);
  if (!date) return false;
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  return date.getTime() > endOfToday.getTime();
}

/** "in 2 hours" / "in 35 minutes"; null once the moment has passed. */
export function relativeFromNow(date: Date | null, locale: string): string | null {
  if (!date) return null;
  const minutes = Math.round((date.getTime() - Date.now()) / 60000);
  if (minutes <= 0) return null;
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "always" });
  return minutes < 60
    ? format.format(minutes, "minute")
    : format.format(Math.round(minutes / 60), "hour");
}

/** Earliest first; bookings without a date go last. */
export function byScheduledAsc(a: BookingItem, b: BookingItem): number {
  const at = parseScheduledDate(a.scheduledDate)?.getTime() ?? Number.POSITIVE_INFINITY;
  const bt = parseScheduledDate(b.scheduledDate)?.getTime() ?? Number.POSITIVE_INFINITY;
  if (at !== bt) return at - bt;
  return (a.scheduledStartTime ?? "").localeCompare(b.scheduledStartTime ?? "");
}

export function formatTimeRange(booking: BookingItem, locale: Locale): string | null {
  return formatClockRange(booking.scheduledStartTime, booking.scheduledEndTime, locale);
}

export function formatBookingAddress(
  address: Record<string, string> | null | undefined,
): string | null {
  if (!address) return null;
  const line = [address.line1, address.city, address.region].filter(Boolean).join(", ");
  return line || null;
}

export function formatLongDate(date: Date, locale: Locale): string {
  return formatDay(date, locale);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Tuesday": for rows whose date box already shows the day and month. */
export function formatWeekday(date: Date, locale: Locale): string {
  return capitalize(new Intl.DateTimeFormat(locale.code, { weekday: "long" }).format(date));
}

/** "Tue, Dec 8": for rows without a date box. */
export function formatShortDate(date: Date, locale: Locale): string {
  return capitalize(
    new Intl.DateTimeFormat(locale.code, { weekday: "short", month: "short", day: "numeric" }).format(
      date,
    ),
  );
}

/**
 * The BFF sends the offering label in English ("Care · Babysitter"); each part
 * is a taxonomy name, so it is localized the same way the search page does.
 */
export function useServiceLabel(): (label: string | null | undefined) => string | null {
  const displayName = useCategoryDisplayName();
  return (label) => {
    const trimmed = label?.trim();
    if (!trimmed) return null;
    return trimmed
      .split(" · ")
      .map((part) => displayName(part.trim()))
      .join(" · ");
  };
}

/* ---------- "Your numbers" ---------- */

export function NumbersSection({ title, stats, loading, footnote, hint }: HomeNumbers) {
  return (
    <Section title={title}>
      <dl className="nx-home-tiles" aria-busy={loading || undefined}>
        {stats.map((stat) => (
          <div key={stat.title} className="nx-home-tile">
            <dt className="nx-small">{stat.title}</dt>
            <dd className="nx-home-tile-value">
              {loading ? (
                <Skeleton width={48} height={22} />
              ) : (
                <>
                  {stat.value}
                  {stat.change ? <span className="nx-small"> {stat.change}</span> : null}
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {hint ? (
        <p className="nx-small" style={{ margin: 0 }}>
          {hint}
        </p>
      ) : null}
      {footnote ? (
        <p className="nx-small" style={{ margin: 0 }}>
          {footnote}
        </p>
      ) : null}
    </Section>
  );
}

/* ---------- focus card: the one thing that matters right now ---------- */

export interface FocusAction {
  href: string;
  label: string;
  ariaLabel?: string;
}

/**
 * `solid` is for something happening today, `amber` for something waiting on
 * an answer, `plain` for a quiet day.
 */
export function FocusCard({
  tone,
  slim,
  live,
  eyebrow,
  title,
  detail,
  also,
  actions,
}: {
  tone: "solid" | "amber" | "plain";
  /** Smaller: for news the viewer cannot act on. */
  slim?: boolean;
  /** Shows a pulsing dot beside the eyebrow: the job is under way. */
  live?: boolean;
  eyebrow: string;
  title: string;
  detail?: string | null;
  /** Other things going on, in a few words each. */
  also?: string[];
  actions: FocusAction[];
}) {
  const headingId = useId();
  const solid = tone === "solid";
  return (
    <section
      className={`nx-home-focus nx-home-focus-${tone}${slim ? " nx-home-focus-slim" : ""}`}
      aria-labelledby={headingId}
    >
      <div className="nx-home-focus-text">
        <span className="nx-home-focus-eyebrow">
          {live ? <span className="nx-home-live-dot" aria-hidden /> : null}
          {eyebrow}
        </span>
        <h2 id={headingId} className="nx-home-focus-title">
          {title}
        </h2>
        {detail ? <p className="nx-home-focus-detail">{detail}</p> : null}
        {also && also.length > 0 ? <p className="nx-home-focus-also">{also.join(" · ")}</p> : null}
      </div>
      {actions.length > 0 ? (
        <div className="nx-home-focus-actions">
          {actions.map((action, index) => (
            <LinkBtn
              key={action.href}
              href={action.href}
              variant={index === 0 ? "primary" : "secondary"}
              size={slim ? "sm" : "md"}
              className={solid ? (index === 0 ? "nx-home-focus-btn" : "nx-home-focus-ghost") : undefined}
              aria-label={action.ariaLabel}
            >
              {action.label}
            </LinkBtn>
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function FocusSkeleton({ label }: { label: string }) {
  return (
    <Card as="div" className="nx-home-focus nx-home-focus-plain" aria-label={label}>
      <span className="nx-home-focus-text">
        <Skeleton width={120} height={16} />
        <Skeleton width="60%" height={28} />
        <Skeleton width="80%" height={18} />
      </span>
    </Card>
  );
}

/** The page while it is unknown which sections it will have. */
export function HomeSkeleton({ label }: { label: string }) {
  return (
    <div className="nx-home-stack nx-home-loading" role="status" aria-label={label}>
      <FocusSkeleton label={label} />
      {[0, 1].map((group) => (
        <Card as="div" key={group} className="nx-card-list">
          {[0, 1, 2].map((row) => (
            <div key={row} className="nx-list-row">
              <Skeleton width={56} height={56} />
              <span className="nx-list-row-text">
                <Skeleton width="55%" height={20} />
                <Skeleton width="80%" height={16} />
              </span>
            </div>
          ))}
        </Card>
      ))}
    </div>
  );
}

/* ---------- compact booking rows inside one card ---------- */

export function HomeRows({ children }: { children: ReactNode }) {
  return (
    <Card as="div" className="nx-home-rows">
      <ul className="nx-home-plain-list">{children}</ul>
    </Card>
  );
}

/** One booking: when, what, status, and up to two small actions. */
export function BookingRow({
  booking,
  title,
  box,
  details,
  forWelper,
  messageAria,
  openLabel,
  openAria,
  messageLabel,
}: {
  booking: BookingItem;
  title: string;
  /** Left box: a time for today's rows, a day for later ones. */
  box: { top?: string; main: string; tone?: "green" };
  details: string | null;
  forWelper: boolean;
  messageLabel: string;
  messageAria: string;
  openLabel: string;
  openAria: string;
}) {
  const statusText = useBookingStatusText();
  return (
    <li className="nx-home-row">
      <span
        className={box.tone === "green" ? "nx-home-datebox nx-home-datebox-green" : "nx-home-datebox"}
        aria-hidden
      >
        {box.top ? <span className="nx-home-datebox-top">{box.top}</span> : null}
        <span className={box.top ? "nx-home-datebox-main" : "nx-home-datebox-time"}>{box.main}</span>
      </span>
      <div className="nx-home-card-text">
        <div className="nx-row nx-gap-2">
          <h3 className="nx-h3 nx-home-h3">{title}</h3>
          <Badge tone={bookingStatusTone(booking.status)}>
            {statusText(booking.status, forWelper, booking.cancellationSource)}
          </Badge>
        </div>
        {details ? <span className="nx-muted">{details}</span> : null}
      </div>
      <div className="nx-row nx-gap-2 nx-home-card-actions">
        <LinkBtn
          href={`/dashboard/messages/${booking.id}`}
          variant="secondary"
          size="sm"
          aria-label={messageAria}
        >
          {messageLabel}
        </LinkBtn>
        <LinkBtn href={`/dashboard/bookings/${booking.id}`} size="sm" aria-label={openAria}>
          {openLabel}
        </LinkBtn>
      </div>
    </li>
  );
}

/* ---------- quick links ---------- */

export function QuickLinks({ title, links }: { title: string; links: HomeLink[] }) {
  return (
    <Section title={title}>
      <ul className="nx-home-links">
        {links.map((link) => (
          <li key={link.href}>
            <LinkBtn href={link.href} variant="secondary" block>
              {link.label}
            </LinkBtn>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* ---------- section with a plain heading above loose cards ---------- */

export function HomeGroup({
  id,
  title,
  badge,
  lead,
  right,
  children,
}: {
  id?: string;
  title: string;
  /** What state the list is in ("Needs your answer"), beside the title. */
  badge?: ReactNode;
  /** One line under the title, in place of a separate announcement above the list. */
  lead?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="nx-home-group">
      <div className="nx-home-group-head">
        <span className="nx-home-group-title">
          <h2 className="nx-h2 nx-home-h2">{title}</h2>
          {badge}
        </span>
        {right}
      </div>
      {lead ? <p className="nx-muted nx-home-group-lead">{lead}</p> : null}
      {children}
    </section>
  );
}

/* ---------- unread notifications ---------- */

/**
 * The latest notifications, narrowed to unread ones here: the API's `isRead`
 * filter treats "false" as true and would return only read ones.
 */
const RECENT_NOTIFICATIONS_LIMIT = 50;
const VISIBLE_NOTIFICATIONS = 5;

export function HomeNotifications() {
  const visits = useNotificationVisits();
  const t = useTranslations("next.home.notifications");
  const tCommon = useTranslations("next.shell.common");
  const labels = useRecentNotificationsLabels();
  const notificationLabels = useDashboardNotificationLabels();
  const dateFnsLocale = useDateFnsLocale();
  const markAsRead = useMarkAsRead();

  const { data, isLoading, isError, refetch } = useNotifications({
    page: 1,
    limit: RECENT_NOTIFICATIONS_LIMIT,
  });

  const rows = useMemo(
    () =>
      (data?.items ?? [])
        .filter((item) => !item.isRead)
        .map((item) => {
          const actionUrl = getNotificationActionUrl(item.metadata);
          return {
            visit: typeof item.metadata?.bookingId === "string" ? visits.get(item.metadata.bookingId) : undefined,
            createdAt: item.createdAt,
            ...mapNotificationToCardProps(item, {
              viewLabel: notificationLabels.view,
              dateLocale: dateFnsLocale,
            }),
            href: actionUrl ? normalizeDashboardActionUrl(actionUrl) : undefined,
          };
        }),
    [data?.items, notificationLabels.view, dateFnsLocale, visits],
  );

  const visible = rows.slice(0, VISIBLE_NOTIFICATIONS);
  const hiddenCount = rows.length - visible.length;

  return (
    <ListSection title={labels.title}>
      {isLoading ? (
        <ListSkeleton rows={2} label={tCommon("loading")} />
      ) : isError ? (
        <div className="nx-list-row">
          <ErrorState
            message={tCommon("loadError")}
            retryLabel={tCommon("retry")}
            onRetry={() => {
              void refetch();
            }}
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="nx-list-row" role="status">
          <span className="nx-list-row-text">
            <span className="nx-list-row-title">{labels.emptyTitle}</span>
            <span className="nx-muted">{labels.emptyDescription}</span>
          </span>
        </div>
      ) : (
        <ul className="nx-home-plain-list">
          {visible.map((row) => {
            const content = (
              <>
                <span className="nx-home-unread-dot" aria-hidden />
                <span className="nx-list-row-text">
                  <span className="nx-list-row-title">{row.title}</span>
                  <VisitContext visit={row.visit} />
                  <span className="nx-muted nx-home-clamp">{humanizeDates(row.message, dateFnsLocale)}</span>
                  <time className="nx-small" dateTime={row.createdAt}>{[row.timestamp, formatMoment(row.createdAt, dateFnsLocale)].filter(Boolean).join(" · ")}</time>
                </span>
              </>
            );
            const markRead = () => markAsRead.mutate(row.id);
            return (
              <li key={row.id}>
                {row.href ? (
                  <Link
                    href={row.href}
                    className="nx-list-row nx-home-notification"
                    onClick={markRead}
                  >
                    {content}
                    <ChevronRight size={18} className="nx-home-notification-chevron" aria-hidden />
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="nx-list-row nx-home-notification"
                    aria-label={t("markReadAria", { title: row.title })}
                    onClick={markRead}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!isLoading && !isError ? (
        <div className="nx-list-row">
          {hiddenCount > 0 ? (
            <span className="nx-muted nx-grow">{t("more", { count: hiddenCount })}</span>
          ) : null}
          <TextLink href="/dashboard/notifications">{notificationLabels.showAll}</TextLink>
        </div>
      ) : null}
    </ListSection>
  );
}

/* ---------- unread conversations ---------- */

/** One line in the side column when someone is waiting for a reply. */
export function UnreadMessagesCard() {
  const t = useTranslations("next.home.messages");
  const { user } = useAuthStore();
  const count = useUnreadConversationCount(user?.id);
  if (count <= 0) return null;
  return (
    <Link href="/dashboard/messages" className="nx-home-unread">
      <span className="nx-home-unread-icon" aria-hidden="true">
        <MessageCircle size={20} />
      </span>
      <span className="nx-col" style={{ gap: 2, minWidth: 0 }}>
        <span className="nx-strong">{t("unread", { count })}</span>
        <span className="nx-small">{t("reply")}</span>
      </span>
      <ChevronRight size={18} aria-hidden className="nx-home-unread-chevron" />
    </Link>
  );
}
