"use client";

/**
 * Pieces shared by the customer and welper home screens: the "Your numbers"
 * card, quick links, the unread-notifications list and booking helpers.
 */

import { useMemo, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { format, isSameDay, type Locale } from "date-fns";

import {
  Btn,
  ErrorState,
  KeyValue,
  LinkBtn,
  ListSection,
  ListSkeleton,
  Section,
  Skeleton,
  TextLink,
} from "@/components/next/ui";
import type { DashboardStatItem } from "@/lib/dashboard/booking-dashboard";
import {
  useClearAllNotifications,
  useMarkAsRead,
  useNotifications,
} from "@/lib/hooks/use-notifications";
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

/** Earliest first; bookings without a date go last. */
export function byScheduledAsc(a: BookingItem, b: BookingItem): number {
  const at = parseScheduledDate(a.scheduledDate)?.getTime() ?? Number.POSITIVE_INFINITY;
  const bt = parseScheduledDate(b.scheduledDate)?.getTime() ?? Number.POSITIVE_INFINITY;
  if (at !== bt) return at - bt;
  return (a.scheduledStartTime ?? "").localeCompare(b.scheduledStartTime ?? "");
}

export function formatTimeRange(booking: BookingItem): string | null {
  if (!booking.scheduledStartTime) return null;
  return booking.scheduledEndTime
    ? `${booking.scheduledStartTime} – ${booking.scheduledEndTime}`
    : booking.scheduledStartTime;
}

export function formatBookingAddress(
  address: Record<string, string> | null | undefined,
): string | null {
  if (!address) return null;
  const line = [address.line1, address.city, address.region].filter(Boolean).join(", ");
  return line || null;
}

export function formatLongDate(date: Date, locale: Locale): string {
  return format(date, "PPPP", { locale });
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
      <div className="nx-col nx-gap-2" aria-busy={loading || undefined} aria-live="polite">
        {stats.map((stat) => (
          <KeyValue
            key={stat.title}
            label={stat.title}
            value={
              loading ? (
                <Skeleton width={48} height={18} />
              ) : (
                <span className="nx-strong">
                  {stat.value}
                  {stat.change ? <span className="nx-small"> {stat.change}</span> : null}
                </span>
              )
            }
          />
        ))}
      </div>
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
  title,
  right,
  children,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="nx-home-group">
      <div className="nx-home-group-head">
        <h2 className="nx-h2 nx-home-h2">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

/* ---------- unread notifications ---------- */

/** Same query as the classic home, so both share one cache entry. */
const RECENT_NOTIFICATIONS_LIMIT = 20;
const VISIBLE_NOTIFICATIONS = 5;

export function HomeNotifications() {
  const t = useTranslations("next.home.notifications");
  const tCommon = useTranslations("next.shell.common");
  const labels = useRecentNotificationsLabels();
  const notificationLabels = useDashboardNotificationLabels();
  const dateFnsLocale = useDateFnsLocale();
  const markAsRead = useMarkAsRead();
  const clearAll = useClearAllNotifications();

  const { data, isLoading, isError, refetch } = useNotifications({
    page: 1,
    limit: RECENT_NOTIFICATIONS_LIMIT,
    isRead: false,
  });

  const rows = useMemo(
    () =>
      (data?.items ?? []).map((item) => {
        const actionUrl = getNotificationActionUrl(item.metadata);
        return {
          ...mapNotificationToCardProps(item, {
            viewLabel: notificationLabels.view,
            dateLocale: dateFnsLocale,
          }),
          href: actionUrl ? normalizeDashboardActionUrl(actionUrl) : undefined,
        };
      }),
    [data?.items, notificationLabels.view, dateFnsLocale],
  );

  const visible = rows.slice(0, VISIBLE_NOTIFICATIONS);
  const hiddenCount = rows.length - visible.length;

  return (
    <ListSection
      title={labels.title}
      right={
        rows.length > 0 ? (
          <Btn
            variant="secondary"
            size="sm"
            onClick={() => clearAll.mutate()}
            loading={clearAll.isPending}
          >
            {labels.clearAll}
          </Btn>
        ) : undefined
      }
    >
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
          {visible.map((row) => (
            <li key={row.id} className="nx-list-row">
              <span className="nx-home-unread-dot" aria-hidden />
              <span className="nx-list-row-text">
                <span className="nx-list-row-title">{row.title}</span>
                <span className="nx-muted nx-home-clamp">{row.message}</span>
                <span className="nx-small">{row.timestamp}</span>
              </span>
              <span className="nx-row nx-gap-2">
                {row.href ? (
                  <LinkBtn
                    href={row.href}
                    variant="secondary"
                    size="sm"
                    aria-label={t("viewAria", { title: row.title })}
                  >
                    {notificationLabels.view}
                  </LinkBtn>
                ) : null}
                <Btn
                  variant="secondary"
                  size="sm"
                  aria-label={t("markReadAria", { title: row.title })}
                  disabled={markAsRead.isPending && markAsRead.variables === row.id}
                  onClick={() => markAsRead.mutate(row.id)}
                >
                  {notificationLabels.markAsRead}
                </Btn>
              </span>
            </li>
          ))}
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
