/**
 * Booking chat (docs/mobile-phase-4-plan.md, P-D5): inbox, messages (newest
 * page first), send and mark-read. Pushes invalidate these keys too.
 */
import { useMemo } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getBookingChatMessages,
  getBookingChatThread,
  getChatInbox,
  markBookingChatRead,
  sendBookingMessage,
  type ChatInboxItem,
  type ChatMessage,
  type ChatMessagesResponse,
} from "@welpco/api-client/services/communication-service";
import { useAuth } from "@/auth/auth-context";
import { inboxForMode, mergeMessagePages, unreadCount } from "@/features/chat/model";
import { queryKeys } from "./keys";

export const CHAT_PAGE_SIZE = 30;
/** Inbox and tab badge refresh while the app is open. */
export const INBOX_POLL_MS = 30_000;
/** The open conversation refreshes this often while it's on screen. */
export const THREAD_POLL_MS = 5_000;

type InfiniteMessages = { pages: ChatMessagesResponse[]; pageParams: number[] };

export function useChatInbox(options: { poll?: boolean } = {}) {
  const { mode, account } = useAuth();
  const query = useQuery({
    queryKey: queryKeys.chatInbox,
    queryFn: getChatInbox,
    refetchInterval: options.poll ? INBOX_POLL_MS : false,
    enabled: !!account,
  });
  const items = useMemo(() => inboxForMode(query.data ?? [], mode), [mode, query.data]);
  return { ...query, items };
}

/** Conversations with unread messages, for the tab badge. */
export function useUnreadChatCount(): number {
  const { account } = useAuth();
  const { items } = useChatInbox({ poll: true });
  return unreadCount(items, account?.id);
}

export function useChatMessages(bookingId: string, options: { poll?: boolean } = {}) {
  const query = useInfiniteQuery({
    queryKey: queryKeys.chatMessages(bookingId),
    queryFn: ({ pageParam }) => getBookingChatMessages(bookingId, { page: pageParam, limit: CHAT_PAGE_SIZE, order: "desc" }),
    initialPageParam: 1,
    getNextPageParam: (last: ChatMessagesResponse) => (last.page < last.totalPages ? last.page + 1 : undefined),
    refetchInterval: options.poll ? THREAD_POLL_MS : false,
    enabled: !!bookingId,
  });
  const messages = useMemo(() => mergeMessagePages(query.data?.pages.map((p) => p.data) ?? []), [query.data]);
  return { ...query, messages };
}

/** The thread itself: whether a block between the two people closes it. */
export function useChatThread(bookingId: string) {
  return useQuery({
    queryKey: queryKeys.chatThread(bookingId),
    queryFn: () => getBookingChatThread(bookingId),
    enabled: !!bookingId,
  });
}

export function useSendMessage(bookingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (content: string) => sendBookingMessage(bookingId, content),
    onSuccess: (message: ChatMessage) => {
      // Show it at once; the next refetch confirms the order.
      queryClient.setQueryData<InfiniteMessages>(queryKeys.chatMessages(bookingId), (old) => {
        if (!old || old.pages.length === 0) return old;
        const [first, ...rest] = old.pages;
        return { ...old, pages: [{ ...first!, data: [message, ...first!.data], total: first!.total + 1 }, ...rest] };
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.chatInbox });
    },
  });
}

export function useMarkChatRead(bookingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => markBookingChatRead(bookingId),
    onSuccess: (thread) => {
      queryClient.setQueryData(queryKeys.chatThread(bookingId), thread);
      queryClient.setQueryData<ChatInboxItem[]>(queryKeys.chatInbox, (old) =>
        old?.map((item) => (item.bookingId === bookingId ? { ...item, lastReadAt: thread.lastReadAt } : item)),
      );
    },
  });
}
