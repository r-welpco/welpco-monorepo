/** Header links shown during welper launch phase (other routes remain reachable by URL). */
export const ADMIN_LAUNCH_NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/reports", label: "Reports" },
  { href: "/users", label: "Users" },
  { href: "/bookings", label: "Bookings" },
  { href: "/jobs", label: "Jobs" },
  { href: "/disputes", label: "Disputes" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/payouts", label: "Payouts" },
  { href: "/promo-codes", label: "Promo codes" },
  { href: "/audit-logs", label: "Audit" },
] as const;
