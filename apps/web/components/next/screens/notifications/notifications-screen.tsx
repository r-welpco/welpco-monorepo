"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bell } from "lucide-react";
import {
  Badge,
  Btn,
  Callout,
  Card,
  EmptyState,
  ErrorState,
  LinkBtn,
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

  const items = useMemo(
    () =>
      (listData?.items ?? []).map((item) => {
        const actionUrl = getNotificationActionUrl(item.metadata);
        return {
          ...mapNotificationToCardProps(item, { viewLabel: labels.view, dateLocale }),
          href: actionUrl ? normalizeDashboardActionUrl(actionUrl) : undefined,
        };
      }),
    [listData?.items, labels.view, dateLocale],
  );
  const visible = showAll ? items : items.filter((item) => !item.isRead);
  const unreadCount = unreadData?.count ?? 0;
  const actionsBusy = markAllAsRead.isPending || clearAll.isPending;
  const actionFailed = markAsRead.isError || markAllAsRead.isError || clearAll.isError;
  const showEmpty = !isLoading && !isError && visible.length === 0;

  return (
    <Page maxWidth={760}>
      <PageHeader
        title={labels.title}
        subtitle={labels.subtitle}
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

      <div className="nx-notifications-bar">
        <div className="nx-notifications-toggle">
          <label htmlFor={switchId}>{labels.showAll}</label>
          <Switch id={switchId} checked={showAll} onChange={setShowAll} label={labels.showAll} />
        </div>
        <span role="status">
          {unreadCount > 0 ? <Badge tone="green">{labels.unreadCount(unreadCount)}</Badge> : null}
        </span>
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
            {visible.map((item) => (
              <li key={item.id} className="nx-notifications-item" data-unread={!item.isRead}>
                <div className="nx-notifications-main">
                  <span className="nx-notifications-dot" aria-hidden />
                  <div className="nx-notifications-text">
                    <div className="nx-notifications-title-line">
                      <h2 className="nx-notifications-title">{item.title}</h2>
                      {!item.isRead ? <Badge tone="green">{labels.newBadge}</Badge> : null}
                    </div>
                    <p className="nx-notifications-body">{item.message}</p>
                    <span className="nx-notifications-time">{item.timestamp}</span>
                  </div>
                </div>
                {item.href || !item.isRead ? (
                  <div className="nx-notifications-actions">
                    {!item.isRead ? (
                      <Btn
                        variant="secondary"
                        size="sm"
                        aria-label={`${labels.markAsRead}: ${item.title}`}
                        onClick={() => markAsRead.mutate(item.id)}
                      >
                        {labels.markAsRead}
                      </Btn>
                    ) : null}
                    {item.href ? (
                      <LinkBtn
                        href={item.href}
                        variant="secondary"
                        size="sm"
                        aria-label={`${item.actionLabel ?? labels.view}: ${item.title}`}
                      >
                        {item.actionLabel ?? labels.view}
                      </LinkBtn>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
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
