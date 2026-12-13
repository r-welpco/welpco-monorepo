"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { format, isToday } from "date-fns";
import type { Locale } from "date-fns";
import { MessageCircle } from "lucide-react";
import {
  Avatar,
  Badge,
  BackLink,
  Card,
  EmptyState,
  ErrorState,
  ListSkeleton,
  Page,
  PageHeader,
} from "@/components/next/ui";
import { bookingStatusTone, useBookingStatusText } from "@/components/next/lib/booking-status";
import { isConversationUnread, useNextChatInbox } from "@/components/next/lib/chat";
import { useMessagesLabels } from "@/lib/i18n/use-dashboard-labels";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import type { ChatInboxItem } from "@/lib/services/communication-service";
import { useAuthStore } from "@/stores/authStore";
import {
  bookingWhen,
  counterpartyName,
  useMessagesText,
  type MessagesLabels,
  type MessagesText,
  type ViewerRole,
} from "./messages-shared";
import { MessagesThread } from "./messages-thread";
import "./messages.css";

const SPLIT_MQ = "(min-width: 768px)";

function subscribeSplitMq(callback: () => void) {
  const mq = window.matchMedia(SPLIT_MQ);
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getSplitMqSnapshot() {
  return window.matchMedia(SPLIT_MQ).matches;
}

function getSplitMqServerSnapshot() {
  return false;
}

/** True when the list and the thread fit side by side. */
function useSplitPaneWide() {
  return useSyncExternalStore(subscribeSplitMq, getSplitMqSnapshot, getSplitMqServerSnapshot);
}

function formatActivityTime(iso: string | null, dateLocale: Locale): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  return format(d, isToday(d) ? "p" : "MMM d", { locale: dateLocale });
}

/** Photo of the other person; falls back to initials when it cannot load. */
function PartyAvatar({ src, name }: { src?: string | null; name: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) return <Avatar name={name} size={48} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote user photo at avatar size
    <img
      src={src}
      alt=""
      width={48}
      height={48}
      className="nx-avatar"
      style={{ width: 48, height: 48 }}
      onError={() => setFailedSrc(src)}
    />
  );
}

function InboxRow({
  item,
  isSelected,
  currentUserId,
  viewerRole,
  labels,
  text,
  unreadLabel,
  statusLabel,
  dateLocale,
}: {
  item: ChatInboxItem;
  isSelected: boolean;
  currentUserId: string;
  viewerRole: ViewerRole;
  labels: MessagesLabels;
  text: MessagesText;
  unreadLabel: string;
  statusLabel: (status: string, isWelper: boolean) => string;
  dateLocale: Locale;
}) {
  const unread = isConversationUnread(item, currentUserId);
  // An account can be on either side of different bookings.
  const status = statusLabel(
    item.status,
    item.myRole ? item.myRole === "welper" : viewerRole === "welper",
  );
  const name = counterpartyName(item, viewerRole, text);
  const when = bookingWhen(item, dateLocale);
  const activity = formatActivityTime(item.lastMessageAt, dateLocale);

  // One sentence for screen readers: who, which booking, when, unread, preview.
  const ariaSummary = [
    name,
    text.service(item.offeringLabel),
    when,
    status,
    unread ? unreadLabel : null,
    item.lastMessagePreview ? labels.lastMessage(item.lastMessagePreview) : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <li>
      <Link
        href={`/dashboard/messages/${item.bookingId}`}
        scroll={false}
        prefetch
        aria-current={isSelected ? "page" : undefined}
        aria-label={ariaSummary}
        className="nx-messages-row"
        data-unread={unread}
      >
        <PartyAvatar src={item.otherPartyPhotoUrl} name={name} />
        <span className="nx-messages-row-text">
          <span className="nx-messages-row-top">
            <span className="nx-messages-name nx-messages-ellipsis">{name}</span>
            {activity ? <span className="nx-messages-time">{activity}</span> : null}
          </span>
          {/* "Service · date · time" on one line when it fits; in a narrow
              list the date and time drop to a second line instead of being cut. */}
          <span className="nx-messages-meta">
            <span className="nx-messages-meta-parts">
              <span className="nx-messages-meta-part nx-messages-ellipsis">
                {text.service(item.offeringLabel)}
              </span>
              {when ? (
                <span className="nx-messages-meta-part nx-messages-meta-when">{when}</span>
              ) : null}
            </span>
          </span>
          {item.lastMessagePreview ? (
            <span className="nx-messages-preview nx-messages-ellipsis">
              {item.lastMessagePreview}
            </span>
          ) : null}
          <span className="nx-messages-row-foot">
            <Badge tone={bookingStatusTone(item.status)}>{status}</Badge>
          </span>
        </span>
        {unread ? <span className="nx-messages-unread" aria-hidden /> : null}
      </Link>
    </li>
  );
}

export function MessagesScreen() {
  const params = useParams();
  const router = useRouter();
  const splitWide = useSplitPaneWide();
  const { status: sessionStatus } = useSession();
  const user = useAuthStore((s) => s.user);
  const { data: inboxData, isLoading, isError, error, refetch } = useNextChatInbox();
  // Most recent conversation first; threads with no message yet go last, soonest booking first.
  const inbox = useMemo(
    () =>
      [...(inboxData ?? [])].sort((a, b) => {
        const left = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
        const right = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
        if (left !== right) return right - left;
        return (a.scheduledDate ?? "").localeCompare(b.scheduledDate ?? "");
      }),
    [inboxData],
  );
  const t = useTranslations("next.messages");
  const tCommon = useTranslations("next.shell.common");

  const rawId = params?.bookingId;
  const idFromRoute = Array.isArray(rawId) ? rawId[0] : rawId;
  const selectedBookingId =
    typeof idFromRoute === "string" && idFromRoute.length > 0 ? idFromRoute : null;

  const viewerRole: ViewerRole = user?.role === "welper" ? "welper" : "customer";
  const labels = useMessagesLabels(viewerRole === "welper");
  const text = useMessagesText();
  const statusLabel = useBookingStatusText();
  const dateLocale = useDateFnsLocale();

  // Side by side, the first conversation opens by itself (as in the classic
  // screen). On a phone the list is its own view, so it stays put.
  const firstBookingId = inbox[0]?.bookingId;
  useEffect(() => {
    if (!user || isLoading || selectedBookingId != null || !splitWide) return;
    if (firstBookingId) router.replace(`/dashboard/messages/${firstBookingId}`);
  }, [user, isLoading, selectedBookingId, splitWide, firstBookingId, router]);

  if (!user) {
    return (
      <Page>
        <PageHeader title={labels.title} />
        {sessionStatus === "unauthenticated" ? (
          <Card>
            <EmptyState icon={<MessageCircle size={24} />} title={labels.signInTitle}>
              {labels.signInDescription}
            </EmptyState>
          </Card>
        ) : (
          <Card>
            <ListSkeleton rows={4} label={t("loadingConversations")} />
          </Card>
        )}
      </Page>
    );
  }

  const view = selectedBookingId ? "thread" : "list";
  const selectedItem = selectedBookingId
    ? inbox.find((item) => item.bookingId === selectedBookingId)
    : undefined;

  return (
    <Page className={view === "thread" ? "nx-thread-page" : undefined}>
      <div className="nx-messages-back" data-view={view}>
        <BackLink href="/dashboard/messages">{t("backToConversations")}</BackLink>
      </div>
      <div className="nx-messages-head" data-view={view}>
        <PageHeader
          title={labels.title}
          subtitle={labels.subtitle}
        />
      </div>

      <div className="nx-messages-layout" data-view={view}>
        <Card as="div" className="nx-messages-list">
          <nav aria-label={labels.conversations}>
            {isLoading ? (
              <ListSkeleton rows={4} label={t("loadingConversations")} />
            ) : isError ? (
              <div className="nx-messages-pad">
                <ErrorState
                  message={
                    error instanceof Error && !(error instanceof TypeError) && error.message
                      ? error.message
                      : labels.loadError
                  }
                  retryLabel={tCommon("retry")}
                  onRetry={() => void refetch()}
                />
              </div>
            ) : inbox.length === 0 ? (
              <EmptyState icon={<MessageCircle size={24} />} title={labels.emptyTitle}>
                {labels.emptyDescription}
              </EmptyState>
            ) : (
              <ul className="nx-messages-items">
                {inbox.map((item) => (
                  <InboxRow
                    key={item.bookingId}
                    item={item}
                    isSelected={item.bookingId === selectedBookingId}
                    currentUserId={user.id}
                    viewerRole={viewerRole}
                    labels={labels}
                    text={text}
                    unreadLabel={t("unread")}
                    statusLabel={statusLabel}
                    dateLocale={dateLocale}
                  />
                ))}
              </ul>
            )}
          </nav>
        </Card>

        {selectedBookingId ? (
          <MessagesThread
            key={selectedBookingId}
            bookingId={selectedBookingId}
            currentUserId={user.id}
            viewerRole={viewerRole}
            counterparty={
              selectedItem ? counterpartyName(selectedItem, viewerRole, text) : null
            }
            inboxItem={selectedItem}
            labels={labels}
            text={text}
            statusLabel={statusLabel}
            dateLocale={dateLocale}
          />
        ) : (
          <Card as="div" className="nx-messages-thread">
            <p className="nx-messages-placeholder nx-muted">
              {isLoading
                ? tCommon("loading")
                : inbox.length === 0
                  ? labels.noneSelected
                  : labels.pickFromList}
            </p>
          </Card>
        )}
      </div>
    </Page>
  );
}
