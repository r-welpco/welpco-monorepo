/**
 * Sidebar sections. Only pages that are maintained are listed; older ones
 * (content, categories, questions, notifications, settings, support tickets,
 * referrals) stay reachable by URL until they are reviewed.
 */
export const ADMIN_NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      { href: "/", label: "Dashboard" },
      { href: "/reports", label: "Reports" },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/bookings", label: "Bookings" },
      { href: "/jobs", label: "Jobs" },
      { href: "/disputes", label: "Disputes" },
      { href: "/reviews", label: "Reviews" },
    ],
  },
  {
    label: "People",
    items: [
      { href: "/users", label: "Users" },
      { href: "/portfolio", label: "Portfolio" },
    ],
  },
  {
    label: "Money",
    items: [
      { href: "/payouts", label: "Payouts" },
      { href: "/promo-codes", label: "Promo codes" },
    ],
  },
  {
    label: "System",
    items: [{ href: "/audit-logs", label: "Audit log" }],
  },
] as const;
