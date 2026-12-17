import { expect, it } from "vitest";
import { orderConversations } from "./inbox";

const slot = { status: "accepted", scheduledDate: "2026-12-17", scheduledStartTime: "09:00", lastMessageAt: null };

it("puts actual messages ahead of empty chats regardless of booking updates", () => {
  const earlier = { ...slot, lastMessageAt: "2026-12-10T12:00Z" };
  const latest = { ...slot, lastMessageAt: "2026-12-11T12:00Z" };
  const items = [slot, earlier, latest];
  expect(orderConversations(items, "2026-12-16")).toEqual([latest, earlier, slot]);
  expect(items[0]).toBe(slot);
});

it("keeps same-day visits in time order and old pending bookings below upcoming ones", () => {
  const old = { ...slot, status: "pending", scheduledDate: "2026-12-01" };
  const later = { ...slot, scheduledStartTime: "14:00" };
  const unknown = { ...slot, scheduledDate: null };
  expect(orderConversations([old, unknown, later, slot], "2026-12-16")).toEqual([slot, later, old, unknown]);
});
