/**
 * Chat presentation rules (docs/mobile-phase-4-plan.md, P-D5). Pure, so they
 * are unit tested.
 */
import type { ChatInboxItem, ChatMessage } from "@welpco/api-client/services/communication-service";
import { orderConversations } from "@welpco/domain";
import type { ActingMode } from "@/auth/acting-role";

/** BFF limit (`SendMessageDto`). */
export const MESSAGE_MAX_LENGTH = 4000;
/** Bubbles from the same sender closer than this read as one group. */
const GROUP_GAP_MS = 5 * 60 * 1000;

export function isUnread(item: Pick<ChatInboxItem, "lastMessageAt" | "lastMessageSenderId" | "lastReadAt" | "unread">, myId: string | undefined): boolean {
  if (item.unread != null) return !!myId && item.unread;
  if (!item.lastMessageAt || !myId || item.lastMessageSenderId === myId) return false;
  if (!item.lastReadAt) return true;
  return Date.parse(item.lastReadAt) < Date.parse(item.lastMessageAt);
}

/**
 * Conversations for the side of the app that's showing. An item without
 * `myRole` (older BFF) is kept rather than hidden.
 */
export function inboxForMode(items: readonly ChatInboxItem[], mode: ActingMode): ChatInboxItem[] {
  return orderConversations(items.filter((item) => !item.myRole || item.myRole === mode));
}

export function unreadCount(items: readonly ChatInboxItem[], myId: string | undefined): number {
  return items.reduce((count, item) => count + (isUnread(item, myId) ? 1 : 0), 0);
}

/** Newest first, each message once (offset pages can overlap while new messages arrive). */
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
  return out.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.id < b.id ? 1 : -1));
}

export interface PendingMessage {
  localId: string;
  content: string;
  createdAt: string;
  status: "sending" | "failed";
}

export type ThreadItem =
  | {
      type: "message";
      contextId?: string;
      startsUnread?: boolean;
      key: string;
      id: string;
      content: string;
      createdAt: string;
      mine: boolean;
      status: "sent" | "sending" | "failed";
      /** First (top) bubble of a run from one sender. */
      groupStart: boolean;
      /** Last (bottom) bubble of a run: shows the time. */
      groupEnd: boolean;
      /** My newest message the other person has read: shows "Seen". */
      seen: boolean;
    }
  | { type: "day"; key: string; day: string };

/** Local calendar day, "YYYY-MM-DD". */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * Rows for an inverted list (index 0 at the bottom): newest first, a day
 * separator above each day's first message, pending sends at the very bottom.
 */
export function buildThreadItems(
  messages: readonly ChatMessage[],
  pending: readonly PendingMessage[],
  myId: string | undefined,
  otherLastReadAt?: string | null,
): ThreadItem[] {
  type Row = { bookingId?: string; read?: boolean; unread?: boolean; id: string; key: string; content: string; createdAt: string; mine: boolean; status: "sent" | "sending" | "failed" };
  const rows: Row[] = [
    ...pending.filter((p) => !messages.some((msg) => msg.id === p.localId))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((p) => ({ id: p.localId, key: `local-${p.localId}`, content: p.content, createdAt: p.createdAt, mine: true, status: p.status })),
    ...messages.map((m) => ({ bookingId: m.bookingId, read: m.seen, unread: m.unread, id: m.id, key: m.id, content: m.content, createdAt: m.createdAt, mine: m.senderId === myId, status: "sent" as const })),
  ];

  const sameGroup = (a: Row | undefined, b: Row | undefined) =>
    !!a &&
    !!b &&
    a.bookingId === b.bookingId &&
    a.mine === b.mine &&
    dayKey(a.createdAt) === dayKey(b.createdAt) &&
    Math.abs(Date.parse(a.createdAt) - Date.parse(b.createdAt)) < GROUP_GAP_MS;

  const readAt = otherLastReadAt ? Date.parse(otherLastReadAt) : NaN;
  const seenKey = rows.find((row) => row.mine && row.status === "sent" && (row.read ?? (Date.parse(row.createdAt) <= readAt)))?.key;

  const firstUnread = [...rows].reverse().find((row) => row.unread);
  const items: ThreadItem[] = [];
  rows.forEach((row, i) => {
    const newer = rows[i - 1];
    const older = rows[i + 1];
    items.push({
      type: "message",
      ...row,
      contextId: !older || older.bookingId !== row.bookingId || dayKey(older.createdAt) !== dayKey(row.createdAt) ? row.bookingId : undefined,
      startsUnread: row === firstUnread,
      groupEnd: !sameGroup(row, newer),
      groupStart: !sameGroup(row, older),
      seen: row.key === seenKey,
    });
    if (!older || dayKey(older.createdAt) !== dayKey(row.createdAt)) {
      items.push({ type: "day", key: `day-${dayKey(row.createdAt)}`, day: dayKey(row.createdAt) });
    }
  });
  return items;
}
