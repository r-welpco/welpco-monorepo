import { apiClient } from "../client";

// ─── Types ──────────────────────────────────────────────────────────────

export interface ChatThread {
  id: string;
  bookingId: string;
  createdAt: string;
  updatedAt: string;
  /**
   * Wave 2 (BFF): the requesting user's last-read cursor for this thread.
   * `null` means "never read". The other party's cursor is intentionally NOT
   * exposed — each user sees only their own read state. Pair with the
   * thread's most recent message timestamp to compute unread state on the
   * client (no more localStorage cursor!).
   */
  lastReadAt: string | null;
  /** A block between the two people closes the conversation: sending is refused. */
  blocked?: boolean;
  /** The requesting user is the one who blocked, and can unblock. */
  blockedByMe?: boolean;
}

export interface ChatMessage {
  bookingId?: string;
  unread?: boolean;
  seen?: boolean;
  id: string;
  senderId: string;
  senderDisplayName: string;
  senderPhotoUrl?: string | null;
  content: string;
  createdAt: string;
}

export interface ChatMessagesResponse {
  data: ChatMessage[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /** When the other participant last opened the chat; absent on an older BFF. */
  otherLastReadAt?: string | null;
}

export interface ChatMessagesParams {
  scope?: "conversation";
  page?: number;
  limit?: number;
  /** `asc` (default): page 1 is the oldest messages. `desc`: page 1 is the newest. */
  order?: "asc" | "desc";
}

export type BookingContext = Pick<ChatInboxItem, "bookingId" | "status" | "scheduledDate" | "scheduledStartTime" | "offeringLabel"> & { open: boolean };

export interface ChatInboxItem {
  bookings?: BookingContext[];
  unread?: boolean;
  bookingId: string;
  status: string;
  scheduledDate: string | null;
  scheduledStartTime: string | null;
  otherPartyId: string;
  /** The requesting user's side of this booking (an account can be on both sides of different bookings). */
  myRole?: "customer" | "welper";
  otherPartyFirstName?: string | null;
  /** First name and last initial ("Jane D."), as the bookings list shows it. */
  otherPartyDisplayName?: string | null;
  otherPartyPhotoUrl?: string | null;
  /**
   * Service label of the booking, same value as the bookings list
   * `offeringLabel` (e.g. "Pet Care · Dog Walks"). Null when unknown; absent
   * on an older BFF.
   */
  offeringLabel?: string | null;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  lastMessageSenderId: string | null;
  sortAt: string;
  /**
   * Wave 2 (BFF): the requesting user's last-read cursor. `null` means the
   * thread has never been opened by the requesting user. Compute unread:
   *   `unread = lastMessageAt != null && (lastReadAt == null || lastReadAt < lastMessageAt)`
   * This replaces the localStorage cursor pattern, which was unreliable across
   * devices and lost on cache clear.
   */
  lastReadAt: string | null;
}

// ─── API Functions ──────────────────────────────────────────────────────

/** Get or create the chat thread for a booking. */
export async function getBookingChatThread(
  bookingId: string
): Promise<ChatThread> {
  return apiClient.get<ChatThread>(`/api/bookings/${bookingId}/chat`);
}

/** List messages in the booking chat (paginated). */
export async function getBookingChatMessages(
  bookingId: string,
  params: ChatMessagesParams = {}
): Promise<ChatMessagesResponse> {
  return apiClient.get<ChatMessagesResponse>(
    `/api/bookings/${bookingId}/chat/messages`,
    { params: params as Record<string, string | number | boolean | undefined> }
  );
}

/** Send a message in the booking chat. */
export async function sendBookingMessage(
  bookingId: string,
  content: string,
  clientMessageId?: string
): Promise<ChatMessage> {
  return apiClient.post<ChatMessage>(
    `/api/bookings/${bookingId}/chat/messages`,
    { content, clientMessageId }
  );
}

/** Chat inbox: participant bookings with last message preview (sorted by activity). */
export async function getChatInbox(): Promise<ChatInboxItem[]> {
  return apiClient.get<ChatInboxItem[]>("/api/chat/inbox");
}

/**
 * Wave 2 (BFF): mark the booking's chat thread as read for the current user.
 * Idempotent — calling twice in a row simply re-bumps the cursor. Returns the
 * updated `ChatThread` so you can swap state without a follow-up read.
 */
export async function markBookingChatRead(bookingId: string): Promise<ChatThread> {
  return apiClient.post<ChatThread>(`/api/bookings/${bookingId}/chat/read`);
}

export function getConversations() {
  return apiClient.get<ChatInboxItem[]>("/api/chat/conversations");
}

export function readMessages(ids: string[]) {
  return apiClient.post<{ ok: boolean }>("/api/chat/read", { ids });
}

export function matchesConversation(item: ChatInboxItem, search: string, service: (label?: string | null) => string) {
  if (!search.trim()) return true;
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const haystack = [item.otherPartyDisplayName, item.otherPartyFirstName,
    ...(item.bookings ?? [item]).map((b) => service(b.offeringLabel))].join(" ");
  return normalize(haystack).includes(normalize(search.trim()));
}

/** A notification can refer to any booking in a conversation. */
export function indexChatBookings(items: readonly ChatInboxItem[] = []) {
  const visits = new Map<string, ChatInboxItem>();
  for (const item of items) {
    for (const booking of item.bookings ?? [item]) {
      visits.set(booking.bookingId, { ...item, ...booking });
    }
  }
  return visits;
}
