import { format } from "date-fns";
import type { Locale } from "date-fns";
import type { BookingItem } from "@/lib/services/booking-service";
import { formatStatusLabel } from "@/lib/constants/booking";

// Counts and stat tiles moved to @welpco/domain (shared with mobile); re-exported
// so web import paths stay stable.
export {
  countUpcomingBookings,
  countPendingForWelper,
  computeCustomerStatsFromBookings,
  computeWelperStatsFromBookings,
  type DashboardStatItem,
} from "@welpco/domain";

export type DashboardActivityItem = {
  id: string;
  type: "booking";
  title: string;
  description: string;
  date: Date;
  href: string;
  user?: { name: string; image?: string };
};

function formatBookingDate(dateStr: string | null, dateLocale?: Locale): string {
  if (!dateStr) return "";
  try {
    const d = dateStr.length === 10 ? new Date(`${dateStr}T00:00:00`) : new Date(dateStr);
    return format(d, "MMM d, yyyy", dateLocale ? { locale: dateLocale } : undefined);
  } catch {
    return dateStr;
  }
}

export function buildDashboardActivities(
  bookings: BookingItem[],
  role: "customer" | "welper",
  limit = 8,
  options?: {
    jobTitle?: string;
    formatStatus?: (status: string) => string;
    dateLocale?: Locale;
  },
): DashboardActivityItem[] {
  const sorted = [...bookings].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
  const formatStatus = options?.formatStatus ?? formatStatusLabel;
  return sorted.slice(0, limit).map((b) => {
    const statusLabel = formatStatus(b.status);
    const when = formatBookingDate(b.scheduledDate, options?.dateLocale);
    const title =
      role === "customer"
        ? (options?.jobTitle ?? "Booking")
        : (options?.jobTitle ?? "Job");
    const parts = [statusLabel];
    if (when) parts.push(when);
    return {
      id: b.id,
      type: "booking",
      title,
      description: parts.join(" · "),
      date: new Date(b.updatedAt),
      href: `/dashboard/bookings/${b.id}`,
    };
  });
}
