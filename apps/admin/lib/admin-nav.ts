import { Headset, LayoutDashboard, ChartNoAxesCombined, CalendarDays, BriefcaseBusiness, MessagesSquare, Star, Users, Images, Wallet, TicketPercent, ClipboardList } from "lucide-react";

/**
 * Sidebar sections. Only pages that are maintained are listed; older ones
 * (content, categories, questions, notifications, settings,
 * referrals) stay reachable by URL. See the Phase 6 review in docs/admin-experience-plan.md.
 */
export const ADMIN_NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      { href: "/", label: "Dashboard", Icon: LayoutDashboard },
      { href: "/reports", label: "Reports", Icon: ChartNoAxesCombined },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/bookings", label: "Bookings", Icon: CalendarDays },
      { href: "/jobs", label: "Jobs", Icon: BriefcaseBusiness },
      { href: "/disputes", label: "Disputes", Icon: MessagesSquare },
      { href: "/support-tickets", label: "Support tickets", Icon: Headset },
      { href: "/reviews", label: "Reviews", Icon: Star },
    ],
  },
  {
    label: "People",
    items: [
      { href: "/users", label: "Users", Icon: Users },
      { href: "/portfolio", label: "Portfolio", Icon: Images },
    ],
  },
  {
    label: "Money",
    items: [
      { href: "/payouts", label: "Payouts", Icon: Wallet },
      { href: "/promo-codes", label: "Promo codes", Icon: TicketPercent },
    ],
  },
  {
    label: "System",
    items: [{ href: "/audit-logs", label: "Audit log", Icon: ClipboardList }],
  },
] as const;

export function adminSection(pathname: string) {
  return ADMIN_NAV_GROUPS.flatMap(group => [...group.items]).find(
    item => pathname === item.href || pathname.startsWith(item.href + "/"),
  );
}
