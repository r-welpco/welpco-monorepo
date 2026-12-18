"use client";

/** Shared conversation queries for both dashboard layouts. */
import { useEffect, useMemo, type RefObject } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import {
  getBookingChatMessages,
  getBookingChatThread,
  readMessages,
  getConversations,
  sendBookingMessage,
  type ChatInboxItem,
  type ChatMessage,
  type ChatMessagesResponse,
} from "@/lib/services/communication-service";

export const CHAT_PAGE_SIZE = 30;
/** The open conversation refreshes this often while the tab is visible. */
export const THREAD_POLL_MS = 5_000;
/** The inbox and the Messages badge refresh this often while the tab is visible. */
export const INBOX_POLL_MS = 20_000;

export const INBOX_KEY = ["chat-inbox", "conversations"] as const;

/** Shares the classic `["booking-chat-messages", bookingId]` prefix. */
function messagesKey(bookingId: string) {
  return ["booking-chat-messages", bookingId, "next-infinite"] as const;
}

type MessagePages = InfiniteData<ChatMessagesResponse, number>;

function useIsAuthenticated(): boolean {
  const { status } = useSession();
  return status === "authenticated";
}

/** Prefer the combined unread flag, including earlier incoming messages. */
export function isConversationUnread(
  item: Pick<ChatInboxItem, "lastMessageAt" | "lastMessageSenderId" | "lastReadAt" | "unread">,
  myId: string | undefined,
): boolean {
  if (item.unread != null) return !!myId && item.unread;
  if (!item.lastMessageAt || !myId || item.lastMessageSenderId === myId) return false;
  if (!item.lastReadAt) return true;
  return Date.parse(item.lastReadAt) < Date.parse(item.lastMessageAt);
}

export function unreadConversationCount(
  items: readonly ChatInboxItem[],
  myId: string | undefined,
): number {
  return items.reduce((count, item) => count + (isConversationUnread(item, myId) ? 1 : 0), 0);
}

/** Oldest first, each message once (pages can overlap while new messages arrive). */
export function mergeMessagePages(pages: readonly (readonly ChatMessage[])[]): ChatMessage[] {
  const seen = new Set<string>();
  const out: ChatMessage[] = [];
  for (const page of pages) {
    for (const message of page) {
      if (seen.has(message.id)) continue;
      seen.add(message.id);
      out.push(message);
    }
  }
  return out.sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.id < b.id ? -1 : 1),
  );
}

/** Chat inbox, refreshed in the background while the tab is visible. */
export function useNextChatInbox() {
  const isAuthenticated = useIsAuthenticated();
  return useQuery({
    queryKey: INBOX_KEY,
    queryFn: () => getConversations(),
    enabled: isAuthenticated,
    staleTime: INBOX_POLL_MS,
    refetchInterval: INBOX_POLL_MS,
    refetchIntervalInBackground: false,
  });
}

/** Conversations with unread messages, for the Messages item in the navigation. */
export function useUnreadConversationCount(myId: string | undefined): number {
  const { data } = useNextChatInbox();
  return useMemo(() => unreadConversationCount(data ?? [], myId), [data, myId]);
}

/**
 * Conversation reached through a booking. The newest page loads first; `fetchNextPage`
 * brings older ones. Refreshes every few seconds while the tab is visible.
 */
export function useNextChatMessages(bookingId: string) {
  const isAuthenticated = useIsAuthenticated();
  const query = useInfiniteQuery({
    queryKey: messagesKey(bookingId),
    queryFn: ({ pageParam }) =>
      getBookingChatMessages(bookingId, { page: pageParam, scope: "conversation", limit: CHAT_PAGE_SIZE, order: "desc" }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: !!bookingId && isAuthenticated,
    refetchInterval: THREAD_POLL_MS,
    refetchIntervalInBackground: false,
  });
  const messages = useMemo(
    () => mergeMessagePages(query.data?.pages.map((page) => page.data) ?? []),
    [query.data],
  );
  return { ...query, messages };
}

/** Sends a message and puts the server's copy in the loaded thread at once. */
export function useNextSendMessage(bookingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ content, localId }: { content: string; localId: string }) =>
      sendBookingMessage(bookingId, content, localId),
    onSuccess: (message) => {
      queryClient.setQueryData<MessagePages>(messagesKey(bookingId), (old) => {
        const first = old?.pages[0];
        if (!old || !first) return old;
        if (old.pages.some((page) => page.data.some((m) => m.id === message.id))) return old;
        return {
          ...old,
          pages: [
            { ...first, data: [message, ...first.data], total: first.total + 1 },
            ...old.pages.slice(1),
          ],
        };
      });
      void queryClient.invalidateQueries({ queryKey: ["booking-chat", bookingId] });
      void queryClient.invalidateQueries({ queryKey: INBOX_KEY });
    },
  });
}


export function useBookingChatThread(bookingId: string | undefined) {
  const isAuthenticated = useIsAuthenticated();
  return useQuery({
    queryKey: ["booking-chat", bookingId],
    queryFn: () => getBookingChatThread(bookingId!),
    enabled: !!bookingId && isAuthenticated,
    staleTime: 60 * 1000,
  });
}

export function useVisibleChatReceipts(logRef: RefObject<HTMLDivElement | null>, updatedAt: number, ready: boolean) {
  const queryClient = useQueryClient();
  // Only acknowledge incoming bubbles that reached the visible viewport.
  useEffect(() => {
    const log = logRef.current;
    if (!log || !ready) return;
    const observer = new IntersectionObserver((entries) => {
      if (document.hidden) return;
      const ids = entries.flatMap((entry) =>
        entry.isIntersecting && entry.target instanceof HTMLElement && entry.target.dataset.unreadId
          ? [entry.target.dataset.unreadId] : []);
      if (!ids.length) return;
      void readMessages(ids.slice(-100)).then(() =>
        queryClient.invalidateQueries({ queryKey: ["chat-inbox"] })
      ).catch(() => { /* Next poll retries unread messages. */ });
    });
    const observe = () => {
      observer.disconnect();
      if (!document.hidden) log.querySelectorAll("[data-unread-id]").forEach((node) => observer.observe(node));
    };
    observe();
    document.addEventListener("visibilitychange", observe);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", observe);
    };
  }, [updatedAt, ready, queryClient, logRef]);
}
