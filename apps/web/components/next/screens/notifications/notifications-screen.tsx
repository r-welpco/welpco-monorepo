"use client";

import { useQueryClient } from "@tanstack/react-query";
import { INBOX_KEY } from "@/components/next/lib/chat";
import type { ChatInboxItem } from "@/lib/services/communication-service";
import { bookingLine, useMessagesText } from "../messages/messages-shared";
import { formatMoment, humanizeDates } from "@/components/next/lib/clock";
import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bell, ChevronRight } from "lucide-react";
import {
  Btn,
  Callout,
  Card,
  EmptyState,
  ErrorState,
  ListSkeleton,
  Page,
  PageHeader,
  Switch,
} from "@/components/next/ui";
import {
  useClearAllNotifications,
  useMarkAllAsRead,
  useMarkAsRead,
  useNotifications,
  useUnreadCount,
} from "@/lib/hooks/use-notifications";
import { normalizeDashboardActionUrl } from "@/lib/i18n/dashboard-navigation";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { useDashboardNotificationLabels } from "@/lib/i18n/use-dashboard-labels";
import {
  getNotificationActionUrl,
  mapNotificationToCardProps,
} from "@/lib/notifications/notification-card-mapper";
import "./notifications.css";

export function NotificationsScreen() {
  const labels = useDashboardNotificationLabels();
  const t = useTranslations("next.notifications");
  const tCommon = useTranslations("next.shell.common");
  const dateLocale = useDateFnsLocale();
  const switchId = useId();
  // Unread only by default, as in the classic screen.
  const [showAll, setShowAll] = useState(false);

  const { data: listData, isLoading, isError, refetch } = useNotifications({ limit: 50 });
  const { data: unreadData } = useUnreadCount();
  const markAsRead = useMarkAsRead();
  const markAllAsRead = useMarkAllAsRead();
  const clearAll = useClearAllNotifications();

  // Only use conversations the shell has already loaded. Notifications need no extra request.
  const inbox = useQueryClient().getQueryData<ChatInboxItem[]>(INBOX_KEY);
  const messages = useMessagesText();
  const items = useMemo(
    () =>
      (listData?.items ?? []).map((item) => {
        const actionUrl = getNotificationActionUrl(item.metadata);
        return {
          conversation: item.category === "message"
            ? inbox?.find((row) => row.bookingId === item.metadata?.bookingId)
            : undefined,
          createdAt: item.createdAt,
          ...mapNotificationToCardProps(item, { viewLabel: labels.view, dateLocale }),
          href: actionUrl ? normalizeDashboardActionUrl(actionUrl) : undefined,
        };
      }),
    [listData?.items, labels.view, dateLocale, inbox],
  );
  const visible = showAll ? items : items.filter((item) => !item.isRead);
  const unreadCount = unreadData?.count ?? 0;
  const actionsBusy = markAllAsRead.isPending || clearAll.isPending;
  const actionFailed = markAsRead.isError || markAllAsRead.isError || clearAll.isError;
  const showEmpty = !isLoading && !isError && visible.length === 0;

  return (
    <Page>
      <PageHeader
        title={labels.title}
        subtitle={
          <span role="status">
            {unreadCount > 0 ? t("subtitleUnread", { count: unreadCount }) : labels.subtitle}
          </span>
        }
        actions={
          unreadCount > 0 || items.length > 0 ? (
            <>
              {unreadCount > 0 ? (
                <Btn
                  variant="secondary"
                  size="sm"
                  disabled={actionsBusy}
                  onClick={() => markAllAsRead.mutate()}
                >
                  {labels.markAllRead}
                </Btn>
              ) : null}
              {items.length > 0 ? (
                <Btn
                  variant="secondary"
                  size="sm"
                  disabled={actionsBusy}
                  onClick={() => clearAll.mutate()}
                >
                  {labels.clearAll}
                </Btn>
              ) : null}
            </>
          ) : undefined
        }
      />

      <div className="nx-notifications-toggle">
        <label htmlFor={switchId}>{labels.showAll}</label>
        <Switch id={switchId} checked={showAll} onChange={setShowAll} label={labels.showAll} />
      </div>

      {actionFailed ? (
        <Callout tone="red" role="alert">
          {t("actionError")}
        </Callout>
      ) : null}

      <Card aria-label={t("listLabel")} style={{ overflow: "hidden" }}>
        {isLoading ? (
          <ListSkeleton rows={4} label={t("loading")} />
        ) : isError ? (
          <div style={{ padding: 16 }}>
            <ErrorState
              message={tCommon("loadError")}
              retryLabel={tCommon("retry")}
              onRetry={() => void refetch()}
            />
          </div>
        ) : showEmpty ? (
          <EmptyState
            icon={<Bell size={24} />}
            title={showAll ? labels.emptyAllTitle : labels.emptyUnreadTitle}
          >
            {showAll ? labels.emptyAllDescription : labels.emptyUnreadDescription}
          </EmptyState>
        ) : (
          <ul className="nx-notifications-items">
            {visible.map((item) => {
              const content = (
                <>
                  <span className="nx-notifications-dot" aria-hidden />
                  <span className="nx-notifications-text">
                    <span className="nx-notifications-title">
                      {!item.isRead ? <span className="nx-sr">{t("unread")} </span> : null}
                      {item.title}
                    </span>
                    {item.conversation ? (
                      <span className="nx-notifications-context">
                        {[item.conversation.otherPartyDisplayName || item.conversation.otherPartyFirstName,
                          bookingLine(item.conversation, messages, dateLocale)].filter(Boolean).join(" · ")}
                      </span>
                    ) : null}
                    <span className="nx-notifications-body">{humanizeDates(item.message, dateLocale)}</span>
                    <time className="nx-notifications-time" dateTime={item.createdAt}>
                      {[item.timestamp, formatMoment(item.createdAt, dateLocale)].filter(Boolean).join(" · ")}
                    </time>
                  </span>
                </>
              );
              const markRead = () => {
                if (!item.isRead) markAsRead.mutate(item.id);
              };
              return (
                <li key={item.id} className="nx-notifications-item" data-unread={!item.isRead}>
                  {item.href ? (
                    // Opening a notification marks it read; the request outlives the navigation.
                    <Link href={item.href} className="nx-notifications-row" onClick={markRead}>
                      {content}
                      <ChevronRight size={18} className="nx-notifications-chevron" aria-hidden />
                    </Link>
                  ) : item.isRead ? (
                    <div className="nx-notifications-row">{content}</div>
                  ) : (
                    <button type="button" className="nx-notifications-row" onClick={markRead}>
                      {content}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <p className="nx-muted nx-notifications-hint">
        {t.rich("settingsHint", {
          link: (chunks) => (
            <Link href="/dashboard/settings?tab=notifications" className="nx-notifications-link">
              {chunks}
            </Link>
          ),
        })}
      </p>
    </Page>
  );
}
