"use client";

import { useNextChatInbox } from "@/components/next/lib/chat";
import { useBookingStatusText } from "@/components/next/lib/booking-status";
import { bookingLine, useMessagesText } from "../messages/messages-shared";
import type { ChatInboxItem } from "@/lib/services/communication-service";
import { useMemo } from "react";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import "./visit-context.css";

// Both notification lists can finish loading before the chat inbox.
export function useNotificationVisits() {
  const { data } = useNextChatInbox();
  return useMemo(() => new Map(data?.map((visit) => [visit.bookingId, visit])), [data]);
}

export function VisitContext({ visit }: {
  visit: ChatInboxItem | undefined;
}) {
  const status = useBookingStatusText();
  const messages = useMessagesText();
  const locale = useDateFnsLocale();
  if (!visit) return null;
  return (
    <span className="nx-notifications-context">
      {[
        visit.otherPartyDisplayName || visit.otherPartyFirstName,
        bookingLine(visit, messages, locale),
        status(visit.status, visit.myRole === "welper"),
      ].filter(Boolean).join(" · ")}
    </span>
  );
}
