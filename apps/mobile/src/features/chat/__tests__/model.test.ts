import type { ChatInboxItem, ChatMessage } from "@welpco/api-client/services/communication-service";
import { buildThreadItems, inboxForMode, isUnread, mergeMessagePages, unreadCount } from "../model";

const ME = "me";
const item = (over: Partial<ChatInboxItem>): ChatInboxItem => ({
  bookingId: "b1",
  status: "accepted",
  scheduledDate: "2026-11-12",
  scheduledStartTime: "14:00:00",
  otherPartyId: "other",
  lastMessageAt: "2026-11-07T10:00:00Z",
  lastMessagePreview: "Hi",
  lastMessageSenderId: "other",
  sortAt: "2026-11-07T10:00:00Z",
  lastReadAt: null,
  ...over,
});
const msg = (id: string, at: string, senderId = "other"): ChatMessage => ({
  id,
  senderId,
  senderDisplayName: "X",
  content: id,
  createdAt: at,
});

describe("unread", () => {
  it("includes unread messages from another booking even after my own reply", () => {
    expect(isUnread(item({ lastMessageSenderId: ME, unread: true }), ME)).toBe(true);
  });
  it("is unread when the other side wrote after my last read", () => {
    expect(isUnread(item({}), ME)).toBe(true);
    expect(isUnread(item({ lastReadAt: "2026-11-07T09:00:00Z" }), ME)).toBe(true);
    expect(isUnread(item({ lastReadAt: "2026-11-07T10:00:01Z" }), ME)).toBe(false);
  });
  it("is never unread for my own last message or an empty thread", () => {
    expect(isUnread(item({ lastMessageSenderId: ME }), ME)).toBe(false);
    expect(isUnread(item({ lastMessageAt: null }), ME)).toBe(false);
  });
  it("counts unread conversations", () => {
    expect(unreadCount([item({}), item({ bookingId: "b2", lastMessageSenderId: ME })], ME)).toBe(1);
  });
});

describe("inboxForMode", () => {
  it("keeps the active role and ranks real messages above newly updated empty bookings", () => {
    const items = [
      item({ bookingId: "old", myRole: "customer", lastMessageAt: "2026-11-01T00:00:00Z" }),
      item({ bookingId: "job", myRole: "welper" }),
      item({ bookingId: "new", myRole: "customer", lastMessageAt: "2026-11-06T00:00:00Z" }),
      item({ bookingId: "legacy", lastMessageAt: null, lastMessagePreview: null, sortAt: "2026-12-01T00:00:00Z" }),
    ];
    expect(inboxForMode(items, "customer").map((i) => i.bookingId)).toEqual(["new", "old", "legacy"]);
    expect(inboxForMode(items, "welper").map((i) => i.bookingId)).toEqual(["job", "legacy"]);
  });
});

describe("mergeMessagePages", () => {
  it("drops duplicates from shifted pages and sorts newest first", () => {
    const merged = mergeMessagePages([
      [msg("c", "2026-11-07T10:02:00Z"), msg("b", "2026-11-07T10:01:00Z")],
      [msg("b", "2026-11-07T10:01:00Z"), msg("a", "2026-11-07T10:00:00Z")],
    ]);
    expect(merged.map((m) => m.id)).toEqual(["c", "b", "a"]);
  });
});

describe("buildThreadItems", () => {
  it("reconciles a failed send when polling confirms delivery", () => {
    const sent = msg("id", "2026-11-07T10:03:00Z", ME);
    const rows = buildThreadItems([sent], [
      { localId: sent.id, createdAt: sent.createdAt, content: sent.content, status: "failed" },
    ], ME);
    expect(rows.filter((row) => row.type === "message")).toEqual([expect.objectContaining({ status: "sent" })]);
  });
  it("breaks runs and respects receipts at booking boundaries", () => {
    const rows = buildThreadItems([
      { ...msg("new", "2026-11-07T10:03:00Z", ME), bookingId: "b", seen: false },
      { ...msg("old", "2026-11-07T10:02:00Z", ME), bookingId: "a", seen: true },
    ], [], ME);
    expect(rows[0]).toMatchObject({ groupStart: true, contextId: "b", seen: false });
    expect(rows[1]).toMatchObject({ groupEnd: true, contextId: "a", seen: true });
  });
  it("groups runs by sender, puts pending sends at the bottom and separates days", () => {
    const items = buildThreadItems(
      [
        msg("m3", "2026-11-07T10:03:00Z", ME),
        msg("m2", "2026-11-07T10:01:00Z"),
        msg("m1", "2026-11-07T10:00:00Z"),
        msg("m0", "2026-11-06T18:00:00Z"),
      ],
      [{ localId: "p1", content: "on my way", createdAt: "2026-11-07T10:04:00Z", status: "sending" }],
      ME,
    );
    expect(items.map((i) => (i.type === "day" ? `day` : i.id))).toEqual(["p1", "m3", "m2", "m1", "day", "m0", "day"]);
    const byId = Object.fromEntries(items.filter((i) => i.type === "message").map((i) => [i.type === "message" ? i.id : "", i]));
    expect(byId.p1).toMatchObject({ mine: true, status: "sending", groupEnd: true, groupStart: false });
    expect(byId.m3).toMatchObject({ mine: true, groupEnd: false, groupStart: true });
    expect(byId.m2).toMatchObject({ mine: false, groupEnd: true, groupStart: false });
    expect(byId.m1).toMatchObject({ groupEnd: false, groupStart: true });
  });

  it("marks only my newest message the other person has read", () => {
    const messages = [
      msg("m4", "2026-11-07T10:06:00Z", ME),
      msg("m3", "2026-11-07T10:03:00Z", ME),
      msg("m2", "2026-11-07T10:01:00Z"),
      msg("m1", "2026-11-07T10:00:00Z", ME),
    ];
    const seen = (readAt?: string | null) =>
      buildThreadItems(messages, [], ME, readAt).flatMap((i) => (i.type === "message" && i.seen ? [i.id] : []));
    expect(seen("2026-11-07T10:04:00Z")).toEqual(["m3"]);
    expect(seen("2026-11-07T10:10:00Z")).toEqual(["m4"]);
    expect(seen("2026-11-07T09:00:00Z")).toEqual([]);
    expect(seen(null)).toEqual([]);
    expect(seen()).toEqual([]);
  });
});
