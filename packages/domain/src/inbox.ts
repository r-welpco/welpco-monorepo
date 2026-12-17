import { isUpcomingBooking } from "./booking-status";
import { serviceTodayIso } from "./booking-window";

interface Conversation {
  status: string;
  scheduledDate: string | null;
  scheduledStartTime: string | null;
  lastMessageAt: string | null;
}

/** Chat activity first. A booking update alone is never a new message. */
export function orderConversations<T extends Conversation>(items: readonly T[], today = serviceTodayIso(null, Date.now())): T[] {
  const upcoming = (item: T) =>
    item.status === "in_progress" ||
    (isUpcomingBooking(item) && !!item.scheduledDate && item.scheduledDate >= today);
  return [...items].sort((a, b) => {
    const left = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
    const right = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
    if (left !== right) return right - left;
    const active = upcoming(a);
    if (active !== upcoming(b)) return active ? -1 : 1;
    const day = (a.scheduledDate ?? "").localeCompare(b.scheduledDate ?? "");
    const time = (a.scheduledStartTime ?? "").localeCompare(b.scheduledStartTime ?? "");
    return active ? day || time : -(day || time);
  });
}
