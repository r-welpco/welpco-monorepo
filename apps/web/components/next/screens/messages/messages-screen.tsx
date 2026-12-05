"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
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
  LinkBtn,
  ListSkeleton,
  Page,
  PageHeader,
} from "@/components/next/ui";
import { useChatInbox } from "@/lib/hooks/use-booking-chat";
import { useBookingStatusLabel, useMessagesLabels } from "@/lib/i18n/use-dashboard-labels";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import type { ChatInboxItem } from "@/lib/services/communication-service";
import { useAuthStore } from "@/stores/authStore";
import {
  bookingLine,
  bookingStatusTone,
  counterpartyName,
  formatBookingDate,
  type MessagesLabels,
  type ViewerRole,
} from "./messages-shared";
import { MessagesThread } from "./messages-thread";
import "./messages.css";


/**
 * Unread rule (same as the classic inbox): the last message was sent by the
 * other person and is newer than the viewer's read cursor, or the viewer has
 * never opened the thread.
 */
function isInboxRowUnread(item: ChatInboxItem, currentUserId: string): boolean {
  if (!item.lastMessageAt || !item.lastMessageSenderId) return false;
  if (item.lastMessageSenderId === currentUserId) return false;
  if (item.lastReadAt == null) return true;
  const lastMs = new Date(item.lastMessageAt).getTime();
  const readMs = new Date(item.lastReadAt).getTime();
  if (!Number.isFinite(lastMs) || !Number.isFinite(readMs)) return false;
  return lastMs > readMs;
}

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
  unreadLabel,
  statusLabel,
  dateLocale,
}: {
  item: ChatInboxItem;
  isSelected: boolean;
  currentUserId: string;
  viewerRole: ViewerRole;
  labels: MessagesLabels;
  unreadLabel: string;
  statusLabel: (status: string) => string;
  dateLocale: Locale;
}) {
  const unread = isInboxRowUnread(item, currentUserId);
  const name = counterpartyName(item, viewerRole, labels);
  const bookingDate = formatBookingDate(item.scheduledDate, dateLocale);
  const activity = formatActivityTime(item.lastMessageAt, dateLocale);

  // One sentence for screen readers: who, which booking, when, unread, preview.
  const ariaSummary = [
    name,
    labels.bookingRef(item.bookingId),
    bookingDate,
    statusLabel(item.status),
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
          <span className="nx-messages-meta nx-messages-ellipsis">
            {bookingLine(item, labels, dateLocale)}
          </span>
          {item.lastMessagePreview ? (
            <span className="nx-messages-preview nx-messages-ellipsis">
              {item.lastMessagePreview}
            </span>
          ) : null}
          <span className="nx-messages-row-foot">
            <Badge tone={bookingStatusTone(item.status)}>{statusLabel(item.status)}</Badge>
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
  const { data: inbox = [], isLoading, isError, error, refetch } = useChatInbox();
  const t = useTranslations("next.messages");
  const tCommon = useTranslations("next.shell.common");

  const rawId = params?.bookingId;
  const idFromRoute = Array.isArray(rawId) ? rawId[0] : rawId;
  const selectedBookingId =
    typeof idFromRoute === "string" && idFromRoute.length > 0 ? idFromRoute : null;

  const viewerRole: ViewerRole = user?.role === "welper" ? "welper" : "customer";
  const labels = useMessagesLabels(viewerRole === "welper");
  const statusLabel = useBookingStatusLabel();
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
    <Page>
      <div className="nx-messages-back" data-view={view}>
        <BackLink href="/dashboard/messages">{t("backToConversations")}</BackLink>
      </div>
      <div className="nx-messages-head" data-view={view}>
        <PageHeader
          title={labels.title}
          subtitle={labels.subtitle}
          actions={
            <LinkBtn href="/dashboard/bookings" variant="secondary" size="sm">
              {labels.backToBookings}
            </LinkBtn>
          }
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
            counterparty={
              selectedItem ? counterpartyName(selectedItem, viewerRole, labels) : null
            }
            inboxItem={selectedItem}
            labels={labels}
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
