"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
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
import { canMessageBookingParticipant } from "@/lib/booking/dispute-report-window";
import {
  useBookingChatMessages,
  useMarkBookingChatRead,
  useSendBookingMessage,
} from "@/lib/hooks/use-booking-chat";
import { useBookingById } from "@/lib/hooks/use-bookings";
import type { ChatInboxItem, ChatMessage } from "@/lib/services/communication-service";
import { bookingLine, bookingStatusTone, type MessagesLabels } from "./messages-shared";

/** Mirrors the 4000-character cap on the server's send-message body. */
const MESSAGE_MAX_LENGTH = 4000;
/** The counter appears once 90% of the cap is used. */
const MESSAGE_COUNTER_THRESHOLD = Math.floor(MESSAGE_MAX_LENGTH * 0.9);
/** Bubbles from one sender closer than this share a single time stamp. */
const GROUP_GAP_MS = 5 * 60 * 1000;

type Receipt = "seen" | "delivered";

interface ThreadRow {
  message: ChatMessage;
  own: boolean;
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
 * Lays the messages out oldest first. "Seen" goes on my newest message the
 * other person has read; "Delivered" on my latest message when it is newer
 * than that.
 */
function buildThreadRows(
  messages: readonly ChatMessage[],
  currentUserId: string,
  otherLastReadAt: string | null | undefined,
  dateLocale: Locale,
): ThreadRow[] {
  const readAt = otherLastReadAt ? Date.parse(otherLastReadAt) : Number.NaN;
  let seenId: string | null = null;
  let lastOwnId: string | null = null;
  for (const message of messages) {
    if (message.senderId !== currentUserId) continue;
    lastOwnId = message.id;
    if (Date.parse(message.createdAt) <= readAt) seenId = message.id;
  }

  return messages.map((message, index) => {
    const previous = messages[index - 1];
    const next = messages[index + 1];
    const day = dayKey(message.createdAt);
    const sameRunAsNext =
      next !== undefined &&
      next.senderId === message.senderId &&
      dayKey(next.createdAt) === day &&
      Math.abs(Date.parse(next.createdAt) - Date.parse(message.createdAt)) < GROUP_GAP_MS;
    const receipt: Receipt | null =
      message.id === seenId ? "seen" : message.id === lastOwnId ? "delivered" : null;
    return {
      message,
      own: message.senderId === currentUserId,
      day:
        !previous || dayKey(previous.createdAt) !== day
          ? format(new Date(message.createdAt), "PPPP", { locale: dateLocale })
          : null,
      groupEnd: !sameRunAsNext,
      receipt,
    };
  });
}

function Composer({
  disabled,
  sending,
  placeholder,
  onSend,
}: {
  disabled: boolean;
  sending: boolean;
  placeholder: string;
  /** Resolves true when the message was accepted; the draft is kept otherwise. */
  onSend: (content: string) => Promise<boolean>;
}) {
  const t = useTranslations("next.messages");
  const inputId = useId();
  const counterId = `${inputId}-counter`;
  const [draft, setDraft] = useState("");
  const draftRevision = useRef(0);
  const inFlight = useRef(false);

  const overLimit = draft.length > MESSAGE_MAX_LENGTH;
  const showCounter = draft.length >= MESSAGE_COUNTER_THRESHOLD || overLimit;
  const sendDisabled = disabled || sending || draft.trim().length === 0 || overLimit;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sendDisabled || inFlight.current) return;
    const submittedRevision = draftRevision.current;
    inFlight.current = true;
    try {
      const sent = await onSend(draft.trim());
      // Keep whatever was typed while the request was on its way.
      if (sent && draftRevision.current === submittedRevision) setDraft("");
    } finally {
      inFlight.current = false;
    }
  };

  return (
    <form className="nx-messages-composer" onSubmit={handleSubmit}>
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
          onChange={(event) => {
            draftRevision.current += 1;
            setDraft(event.currentTarget.value);
          }}
        />
        <Btn type="submit" disabled={sendDisabled}>
          {sending ? t("sending") : t("send")}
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
  counterparty,
  inboxItem,
  labels,
  statusLabel,
  dateLocale,
}: {
  bookingId: string;
  currentUserId: string;
  /** Name of the other person when the conversation is in the inbox. */
  counterparty: string | null;
  inboxItem: ChatInboxItem | undefined;
  labels: MessagesLabels;
  statusLabel: (status: string) => string;
  dateLocale: Locale;
}) {
  const t = useTranslations("next.messages");
  const tCommon = useTranslations("next.shell.common");
  const [chatError, setChatError] = useState<string | null>(null);
  const { data: booking } = useBookingById(bookingId);
  const {
    data: chatData,
    isLoading: messagesLoading,
    isError: messagesError,
    refetch: refetchMessages,
  } = useBookingChatMessages(bookingId, { limit: 100 });
  const sendMessage = useSendBookingMessage(bookingId);
  const { mutate: markRead } = useMarkBookingChatRead(bookingId);

  // Opening a conversation marks it read (server side, idempotent); the hook
  // clears the unread dot in the list straight away.
  useEffect(() => {
    markRead();
  }, [bookingId, markRead]);

  const messages = chatData?.data;
  const otherLastReadAt = chatData?.otherLastReadAt;
  const rows = useMemo(
    () => buildThreadRows(messages ?? [], currentUserId, otherLastReadAt, dateLocale),
    [messages, currentUserId, otherLastReadAt, dateLocale],
  );

  // Keep the newest message in view, without moving the page itself.
  const logRef = useRef<HTMLDivElement | null>(null);
  const lastMessageId = rows.length > 0 ? rows[rows.length - 1]!.message.id : null;
  useEffect(() => {
    const log = logRef.current;
    if (!log || !lastMessageId) return;
    log.scrollTop = log.scrollHeight;
  }, [lastMessageId]);

  const messagingOpen = booking ? canMessageBookingParticipant(booking) : false;
  const status = booking?.status ?? inboxItem?.status;
  const heading = counterparty ?? labels.threadBooking(bookingId);
  const showEmpty = !messagesLoading && !messagesError && rows.length === 0;

  const handleSend = async (content: string): Promise<boolean> => {
    setChatError(null);
    try {
      await sendMessage.mutateAsync(content);
      return true;
    } catch (err) {
      // Server reasons are shown as sent; a dropped connection gets our own wording.
      setChatError(
        err instanceof Error && !(err instanceof TypeError) && err.message
          ? err.message
          : labels.sendFailed,
      );
      return false;
    }
  };

  return (
    <Card className="nx-messages-thread" aria-label={t("conversationWith", { name: heading })}>
      <div className="nx-messages-thread-head">
        <div className="nx-messages-thread-title">
          <h2 className="nx-h2" style={{ overflowWrap: "anywhere" }}>
            {heading}
          </h2>
          <div className="nx-messages-thread-sub" aria-live="polite">
            <span>
              {inboxItem ? bookingLine(inboxItem, labels, dateLocale) : labels.bookingRef(bookingId)}
            </span>
            {status ? <Badge tone={bookingStatusTone(status)}>{statusLabel(status)}</Badge> : null}
          </div>
        </div>
        <LinkBtn href={`/dashboard/bookings/${bookingId}`} variant="secondary" size="sm">
          {labels.viewBooking}
        </LinkBtn>
      </div>

      {chatError || (!messagingOpen && booking) ? (
        <div className="nx-messages-notices">
          {chatError ? (
            <Callout tone="red" role="alert">
              {chatError}
            </Callout>
          ) : null}
          {!messagingOpen && booking ? (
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
        aria-busy={messagesLoading || undefined}
        tabIndex={0}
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
            onRetry={() => void refetchMessages()}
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

        {!messagesLoading && !messagesError
          ? rows.map((row) => {
              const time = format(new Date(row.message.createdAt), "p", { locale: dateLocale });
              return (
                <div key={row.message.id} style={{ display: "contents" }}>
                  {row.day ? <span className="nx-messages-day">{row.day}</span> : null}
                  <p className="nx-messages-bubble" data-own={row.own}>
                    <span className="nx-sr">{row.message.senderDisplayName}: </span>
                    {row.message.content}
                  </p>
                  {row.groupEnd || row.receipt ? (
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
        disabled={!messagingOpen || messagesLoading}
        sending={sendMessage.isPending}
        placeholder={labels.composerPlaceholder}
        onSend={handleSend}
      />
    </Card>
  );
}
