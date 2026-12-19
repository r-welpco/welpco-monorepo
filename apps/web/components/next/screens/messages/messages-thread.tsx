"use client";

import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { isUserBlockedError } from "@welpco/api-client/services/user-safety-service";
import { format } from "date-fns";
import type { Locale } from "date-fns";
import { MessageSquare } from "lucide-react";
import {
  Badge,
  Btn,
  Callout,
  Card,
  ErrorState,
  Input,
  LinkBtn,
  Skeleton,
} from "@/components/next/ui";
import { bookingStatusTone } from "@/components/next/lib/booking-status";
import { useNextChatMessages, useNextSendMessage } from "@/lib/hooks/use-booking-chat";
import { UserSafetyMenu } from "@/components/next/safety/user-safety-menu";
import { canMessageBookingParticipant } from "@/lib/booking/dispute-report-window";
import { useBookingChatThread, useVisibleChatReceipts } from "@/lib/hooks/use-booking-chat";
import { useBookingById } from "@/lib/hooks/use-bookings";
import type { ChatInboxItem, ChatMessage } from "@/lib/services/communication-service";
import {
  bookingLine,
  type MessagesLabels,
  type MessagesText,
  type ViewerRole,
} from "./messages-shared";

/** Mirrors the 4000-character cap on the server's send-message body. */
const MESSAGE_MAX_LENGTH = 4000;
/** The counter appears once 90% of the cap is used. */
const MESSAGE_COUNTER_THRESHOLD = Math.floor(MESSAGE_MAX_LENGTH * 0.9);
/** Bubbles from one sender closer than this share a single time stamp. */
const GROUP_GAP_MS = 5 * 60 * 1000;

/** Closer to the bottom than this, new messages keep the thread pinned there. */
const STICK_TO_BOTTOM_PX = 96;

/** Suggested texts above an empty message box (same sets as the mobile app). */
const CUSTOMER_REPLIES = ["thanks", "onMyWayHome", "runningLate", "seeYouSoon"] as const;
const WELPER_REPLIES = ["onMyWay", "arrived", "runningLate", "thanks"] as const;

type Receipt = "seen" | "delivered";
type RowStatus = "sent" | "sending" | "failed";

/** A message typed here: on its way, refused, or accepted by the server. */
interface LocalMessage {
  localId: string;
  content: string;
  createdAt: string;
  status: "sending" | "failed";
  /** The server's copy once accepted; it stands in until the thread refreshes. */
  delivered?: ChatMessage;
}

interface ThreadRow {
  bookingId?: string;
  unreadId?: string;
  showContext?: boolean;
  seen?: boolean;
  /** Stable for the life of a message, from the moment it is typed. */
  key: string;
  localId: string | null;
  senderName: string | null;
  content: string;
  createdAt: string;
  own: boolean;
  status: RowStatus;
  /** Day label to print above this bubble, when the day changes. */
  day: string | null;
  /** Last bubble of a run: carries the time. */
  groupEnd: boolean;
  receipt: Receipt | null;
}

function dayKey(iso: string): string {
  return format(new Date(iso), "yyyy-MM-dd");
}

/**
 * Lays the messages out oldest first, with the ones still being sent (or
 * refused) at the very bottom. "Seen" goes on my newest message the other
 * person has read; "Delivered" on my latest message when it is newer than that.
 */
function buildThreadRows(
  messages: readonly ChatMessage[],
  local: readonly LocalMessage[],
  currentUserId: string,
  otherLastReadAt: string | null | undefined,
  dateLocale: Locale,
): ThreadRow[] {
  type Base = Pick<
    ThreadRow,
    "bookingId" | "unreadId" | "seen" | "key" | "localId" | "senderName" | "content" | "createdAt" | "own" | "status"
  > & { id: string | null };

  // A message sent from here keeps the key it was typed under.
  const localKeyByServerId = new Map<string, string>();
  const serverIds = new Set(messages.map((message) => message.id));
  const accepted: ChatMessage[] = [];
  for (const item of local) {
    if (!item.delivered) continue;
    localKeyByServerId.set(item.delivered.id, `local-${item.localId}`);
    if (!serverIds.has(item.delivered.id)) accepted.push(item.delivered);
  }

  const sent: Base[] = [...messages, ...accepted]
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.id < b.id ? -1 : 1))
    .map((message) => ({
      id: message.id,
      bookingId: message.bookingId,
      seen: message.seen,
      unreadId: message.unread ? message.id : undefined,
      key: localKeyByServerId.get(message.id) ?? message.id,
      localId: null,
      senderName: message.senderDisplayName,
      content: message.content,
      createdAt: message.createdAt,
      own: message.senderId === currentUserId,
      status: "sent",
    }));
  const unsent: Base[] = local
    .filter((item) => !item.delivered && !serverIds.has(item.localId))
    .map((item) => ({
      id: null,
      key: `local-${item.localId}`,
      localId: item.localId,
      senderName: null,
      content: item.content,
      createdAt: item.createdAt,
      own: true,
      status: item.status,
    }));
  const all = [...sent, ...unsent];

  const readAt = otherLastReadAt ? Date.parse(otherLastReadAt) : Number.NaN;
  let seenKey: string | null = null;
  let lastOwnKey: string | null = null;
  for (const row of sent) {
    if (!row.own) continue;
    lastOwnKey = row.key;
    if (row.seen ?? (Date.parse(row.createdAt) <= readAt)) seenKey = row.key;
  }

  return all.map((row, index) => {
    const previous = all[index - 1];
    const next = all[index + 1];
    const day = dayKey(row.createdAt);
    const sameRunAsNext =
      next !== undefined &&
      next.bookingId === row.bookingId &&
      next.own === row.own &&
      next.status === row.status &&
      dayKey(next.createdAt) === day &&
      Math.abs(Date.parse(next.createdAt) - Date.parse(row.createdAt)) < GROUP_GAP_MS;
    const receipt: Receipt | null =
      row.key === seenKey ? "seen" : row.key === lastOwnKey ? "delivered" : null;
    return {
      key: row.key,
      bookingId: row.bookingId,
      unreadId: row.unreadId,
      showContext: previous?.bookingId !== row.bookingId || !previous || dayKey(previous.createdAt) !== day,
      localId: row.localId,
      senderName: row.senderName,
      content: row.content,
      createdAt: row.createdAt,
      own: row.own,
      status: row.status,
      day:
        !previous || dayKey(previous.createdAt) !== day
          ? format(new Date(row.createdAt), "PPPP", { locale: dateLocale })
          : null,
      groupEnd: !sameRunAsNext,
      receipt,
    };
  });
}

function Composer({
  draftKey,
  disabled,
  placeholder,
  quickReplies,
  onSend,
}: {
  draftKey: string;
  disabled: boolean;
  placeholder: string;
  /** Ready-made texts offered while the box is empty; one click fills it. */
  quickReplies: readonly string[];
  onSend: (content: string) => void;
}) {
  const t = useTranslations("next.messages");
  const inputId = useId();
  const counterId = `${inputId}-counter`;
  const cache = useQueryClient();
  const [draft, update] = useState(() => cache.getQueryData<string>(["draft", draftKey]) ?? "");
  function setDraft(value: string) {
    update(value);
    cache.setQueryData(["draft", draftKey], value);
  }

  const overLimit = draft.length > MESSAGE_MAX_LENGTH;
  const showCounter = draft.length >= MESSAGE_COUNTER_THRESHOLD || overLimit;
  const sendDisabled = disabled || draft.trim().length === 0 || overLimit;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sendDisabled) return;
    onSend(draft.trim());
    setDraft("");
  };

  return (
    <form className="nx-messages-composer" onSubmit={handleSubmit}>
      {!disabled && draft.length === 0 && quickReplies.length > 0 ? (
        <div role="group" aria-label={t("quickRepliesLabel")} className="nx-messages-quick">
          {quickReplies.map((text) => (
            <button
              key={text}
              type="button"
              className="nx-messages-quick-chip"
              onClick={() => setDraft(text)}
            >
              {text}
            </button>
          ))}
        </div>
      ) : null}
      <div className="nx-messages-composer-line">
        <label htmlFor={inputId} className="nx-sr">
          {t("messageLabel")}
        </label>
        <Input
          id={inputId}
          type="text"
          value={draft}
          maxLength={MESSAGE_MAX_LENGTH}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete="off"
          enterKeyHint="send"
          aria-invalid={overLimit ? true : undefined}
          aria-describedby={showCounter ? counterId : undefined}
          onChange={(event) => setDraft(event.currentTarget.value)}
        />
        <Btn type="submit" disabled={sendDisabled}>
          {t("send")}
        </Btn>
      </div>
      {showCounter ? (
        <span
          id={counterId}
          className="nx-messages-counter"
          data-over={overLimit}
          role={overLimit ? "alert" : undefined}
        >
          {overLimit
            ? t("tooLong", { count: draft.length - MESSAGE_MAX_LENGTH })
            : t("charactersLeft", { count: MESSAGE_MAX_LENGTH - draft.length })}
        </span>
      ) : null}
    </form>
  );
}

export function MessagesThread({
  bookingId,
  currentUserId,
  viewerRole,
  counterparty,
  inboxItem,
  labels,
  text,
  statusLabel,
  dateLocale,
}: {
  bookingId: string;
  currentUserId: string;
  /** The side of the account that is signed in; used until the booking says more. */
  viewerRole: ViewerRole;
  /** Name of the other person when the conversation is in the inbox. */
  counterparty: string | null;
  inboxItem: ChatInboxItem | undefined;
  labels: MessagesLabels;
  text: MessagesText;
  statusLabel: (status: string, isWelper: boolean) => string;
  dateLocale: Locale;
}) {
  const t = useTranslations("next.messages");
  const tCommon = useTranslations("next.shell.common");
  const tSafety = useTranslations("next.safety");
  const [chatError, setChatError] = useState<string | null>(null);
  const [local, setLocal] = useState<LocalMessage[]>([]);
  const { data: booking } = useBookingById(bookingId);
  const thread = useNextChatMessages(bookingId);
  // Only read for the block flags; opening the conversation fills this cache.
  const { data: threadInfo } = useBookingChatThread(bookingId);
  const queryClient = useQueryClient();
  const { mutateAsync: sendAsync } = useNextSendMessage(bookingId);
  const router = useRouter();
  const contexts = inboxItem?.bookings ?? [];
  const choices = contexts.filter((b) => b.open || b.bookingId === bookingId);
  const current = contexts.find((b) => b.bookingId === bookingId);

  const messages = thread.messages;
  const messagesLoading = thread.isPending;
  // A refresh that fails keeps what is already on screen.
  const messagesError = thread.isError && !thread.data;

  // The newest page is refetched while the thread is open, so this stays fresh.
  const otherLastReadAt = thread.data?.pages[0]?.otherLastReadAt;
  const rows = useMemo(
    () => buildThreadRows(messages, local, currentUserId, otherLastReadAt, dateLocale),
    [messages, local, currentUserId, otherLastReadAt, dateLocale],
  );

  // Scrolling, without moving the page itself: follow new messages only when
  // the reader is already at the bottom, and hold the place when earlier
  // messages are added above.
  const logRef = useRef<HTMLDivElement | null>(null);
  useVisibleChatReceipts(logRef, thread.dataUpdatedAt, thread.isSuccess);
  const firstUnread = rows.find((row) => row.unreadId);
  const stickToBottom = useRef(true);
  const previousHeight = useRef(0);
  const previousFirstKey = useRef<string | null>(null);
  const firstKey = rows[0]?.key ?? null;
  useLayoutEffect(() => {
    const log = logRef.current;
    if (!log) return;
    if (stickToBottom.current) {
      log.scrollTop = log.scrollHeight;
    } else if (previousFirstKey.current !== null && previousFirstKey.current !== firstKey) {
      log.scrollTop += log.scrollHeight - previousHeight.current;
    }
    previousHeight.current = log.scrollHeight;
    previousFirstKey.current = firstKey;
  }, [rows, firstKey, messagesLoading]);

  const handleScroll = () => {
    const log = logRef.current;
    if (!log) return;
    stickToBottom.current =
      log.scrollHeight - log.scrollTop - log.clientHeight < STICK_TO_BOTTOM_PX;
  };

  const iAmWelper = booking
    ? booking.welperId === currentUserId
    : inboxItem?.myRole
      ? inboxItem.myRole === "welper"
      : viewerRole === "welper";
  const quickReplies = useMemo(
    () => (iAmWelper ? WELPER_REPLIES : CUSTOMER_REPLIES).map((key) => t(`quick.${key}`)),
    [iAmWelper, t],
  );

  const blocked = threadInfo?.blocked === true;
  const messagingOpen = !!booking && canMessageBookingParticipant(booking) && !blocked;
  const otherUserId = booking ? (iAmWelper ? booking.customerId : booking.welperId) : undefined;
  const status = booking?.status ?? inboxItem?.status;
  // A conversation opened by link may not be in the inbox; the booking then
  // gives the name, and failing that a plain word. Never an internal id.
  const nameFromBooking = (
    iAmWelper ? booking?.customerFirstName : booking?.welperDisplayName
  )?.trim();
  const heading =
    counterparty || nameFromBooking || text.otherPartyFallback(iAmWelper ? "welper" : "customer");
  const lineSource = {
    offeringLabel: current?.offeringLabel ?? booking?.offeringLabel,
    scheduledDate: current?.scheduledDate ?? booking?.scheduledDate ?? null,
    scheduledStartTime: current?.scheduledStartTime ?? booking?.scheduledStartTime ?? null,
  };
  const showEmpty = !messagesLoading && !messagesError && rows.length === 0;
  const sendFailedLabel = labels.sendFailed;

  const deliver = useCallback(
    async (localId: string, content: string) => {
      setChatError(null);
      setLocal((list) =>
        list.map((item) => (item.localId === localId ? { ...item, status: "sending" } : item)),
      );
      try {
        const delivered = await sendAsync({ localId, content });
        setLocal((list) =>
          list.map((item) => (item.localId === localId ? { ...item, delivered } : item)),
        );
      } catch (err) {
        setLocal((list) =>
          list.map((item) => (item.localId === localId ? { ...item, status: "failed" } : item)),
        );
        // Server reasons are shown as sent; a dropped connection (reported by
        // the API client with status 0) gets our own wording.
        const fromServer =
          err instanceof Error &&
          !(err instanceof TypeError) &&
          (err as { statusCode?: number }).statusCode !== 0;
        setChatError(fromServer && err.message ? err.message : sendFailedLabel);
        // The other person blocked while this was open: show the closed note.
        if (isUserBlockedError(err)) {
          void queryClient.invalidateQueries({ queryKey: ["booking-chat", bookingId] });
        }
      }
    },
    [sendAsync, sendFailedLabel, queryClient, bookingId],
  );

  const handleSend = (content: string) => {
    const localId = crypto.randomUUID();
    stickToBottom.current = true;
    setLocal((list) => [
      ...list,
      { localId, content, createdAt: new Date().toISOString(), status: "sending" },
    ]);
    void deliver(localId, content);
  };

  return (
    <Card className="nx-messages-thread" aria-label={t("conversationWith", { name: heading })}>
      <div className="nx-messages-thread-head">
        <div className="nx-messages-thread-title">
          <h2 className="nx-h2" style={{ overflowWrap: "anywhere" }}>
            {heading}
          </h2>
          <div className="nx-messages-thread-sub" aria-live="polite">
            {choices.length > 1 ? (
              <select className="nx-chat-context" aria-label={t("context")} value={bookingId}
                onChange={(event) => {
                  // The draft follows the person, not the booking it was typed under.
                  const typed = queryClient.getQueryData<string>(["draft", `${currentUserId}:${bookingId}`]);
                  if (typed) {
                    queryClient.setQueryData(["draft", `${currentUserId}:${event.target.value}`], typed);
                    queryClient.setQueryData(["draft", `${currentUserId}:${bookingId}`], "");
                  }
                  router.replace(`/dashboard/messages/${event.target.value}`, { scroll: false });
                }}>
                {choices.map((b) => (
                  <option key={b.bookingId} value={b.bookingId}>{bookingLine(b, text, dateLocale)}</option>
                ))}
              </select>
            ) : <span>{bookingLine(lineSource, text, dateLocale)}</span>}
            {status ? (
              <Badge tone={bookingStatusTone(status)}>{statusLabel(status, iAmWelper)}</Badge>
            ) : null}
          </div>
        </div>
        <div className="nx-row nx-gap-2">
          <LinkBtn href={`/dashboard/bookings/${bookingId}`} variant="secondary" size="sm">
            {labels.viewBooking}
          </LinkBtn>
          {otherUserId ? <UserSafetyMenu userId={otherUserId} name={heading} bookingId={bookingId} /> : null}
        </div>
      </div>

      {(chatError && rows.some((row) => row.status === "failed")) || (!messagingOpen && booking) ? (
        <div className="nx-messages-notices">
          {chatError && !blocked ? (
            <Callout tone="red" role="alert">
              {chatError}
            </Callout>
          ) : null}
          {blocked ? (
            <Callout tone="amber">
              {threadInfo?.blockedByMe
                ? tSafety("blockedByMe", { name: heading })
                : tSafety("conversationClosed")}
            </Callout>
          ) : !messagingOpen && booking ? (
            <Callout tone="amber">{labels.messagingClosed}</Callout>
          ) : null}
        </div>
      ) : null}

      <div
        ref={logRef}
        className="nx-messages-log"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label={labels.threadTitle}
        aria-busy={messagesLoading || thread.isFetchingNextPage || undefined}
        tabIndex={0}
        onScroll={handleScroll}
      >
        {messagesLoading ? (
          <div className="nx-messages-skeleton" role="status" aria-label={t("loadingMessages")}>
            <Skeleton width="60%" height={46} style={{ borderRadius: 18 }} />
            <Skeleton width="50%" height={46} style={{ borderRadius: 18, alignSelf: "flex-end" }} />
            <Skeleton width="70%" height={62} style={{ borderRadius: 18 }} />
          </div>
        ) : messagesError ? (
          <ErrorState
            message={t("threadLoadError")}
            retryLabel={tCommon("retry")}
            onRetry={() => void thread.refetch()}
          />
        ) : null}

        {showEmpty ? (
          <div className="nx-empty" style={{ margin: "auto 0" }}>
            <span className="nx-empty-icon" aria-hidden>
              <MessageSquare size={24} />
            </span>
            <p className="nx-strong" style={{ margin: 0 }}>
              {t("emptyThreadTitle")}
            </p>
            <p className="nx-muted" style={{ margin: 0 }}>
              {t("emptyThreadBody")}
            </p>
          </div>
        ) : null}

        {!messagesLoading && !messagesError && thread.hasNextPage ? (
          <div className="nx-messages-earlier">
            <Btn
              variant="secondary"
              size="sm"
              disabled={thread.isFetchingNextPage}
              onClick={() => {
                stickToBottom.current = false;
                void thread.fetchNextPage();
              }}
            >
              {thread.isFetchingNextPage ? t("loadingEarlier") : t("loadEarlier")}
            </Btn>
          </div>
        ) : null}

        {!messagesLoading && !messagesError
          ? rows.map((row) => {
              const context = row.showContext && contexts.length > 1
                ? contexts.find((b) => b.bookingId === row.bookingId) : undefined;
              const time = format(new Date(row.createdAt), "p", { locale: dateLocale });
              return (
                <div key={row.key} style={{ display: "contents" }}>
                  {row.day ? <span className="nx-messages-day">{row.day}</span> : null}
                  {context && <a className="nx-chat-marker" href={`/dashboard/bookings/${context.bookingId}`}>{bookingLine(context, text, dateLocale)}</a>}
                  {row === firstUnread && <span className="nx-chat-divider">{t("newMessages")}</span>}
                  <p data-unread-id={row.unreadId} className="nx-messages-bubble" data-own={row.own} data-status={row.status}>
                    {row.status === "sent" ? <span className="nx-sr">{row.own ? t("youPrefix", { preview: "" }) : `${heading}: `}</span> : null}
                    {row.content}
                  </p>
                  {row.status === "failed" && row.localId ? (
                    <span className="nx-messages-stamp" data-own data-failed>
                      {t("notSent")}
                      <button
                        type="button"
                        className="nx-messages-retry"
                        aria-label={t("retrySendAria", { message: row.content.slice(0, 80) })}
                        onClick={() => {
                          if (row.localId) void deliver(row.localId, row.content);
                        }}
                      >
                        {t("retrySend")}
                      </button>
                    </span>
                  ) : row.status === "sending" ? (
                    <span className="nx-messages-stamp" data-own>
                      {t("sending")}
                    </span>
                  ) : row.groupEnd || row.receipt ? (
                    <span className="nx-messages-stamp" data-own={row.own}>
                      {time}
                      {row.receipt ? ` · ${t(row.receipt)}` : ""}
                    </span>
                  ) : null}
                </div>
              );
            })
          : null}
      </div>

      <Composer
        draftKey={`${currentUserId}:${bookingId}`}
        disabled={!messagingOpen || messagesLoading}
        placeholder={labels.composerPlaceholder}
        quickReplies={quickReplies}
        onSend={handleSend}
      />
    </Card>
  );
}
