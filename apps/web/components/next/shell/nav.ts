import {
  CalendarCheck,
  Home,
  MessageCircle,
  Search,
  ClipboardList,
  Briefcase,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type NextRole = "customer" | "welper";

export interface NextNavItem {
  key: "home" | "search" | "posts" | "bookings" | "messages" | "jobs" | "market" | "earnings";
  href: string;
  icon: LucideIcon;
  /** Path prefixes (besides `href`) that keep this item highlighted. */
  also?: string[];
}

const CUSTOMER_NAV: NextNavItem[] = [
  { key: "home", href: "/dashboard", icon: Home },
  { key: "search", href: "/dashboard/search", icon: Search, also: ["/dashboard/booking/new", "/welper", "/search"] },
  { key: "posts", href: "/dashboard/marketplace", icon: ClipboardList },
  { key: "bookings", href: "/dashboard/bookings", icon: CalendarCheck, also: ["/dashboard/disputes"] },
  { key: "messages", href: "/dashboard/messages", icon: MessageCircle },
];

const WELPER_NAV: NextNavItem[] = [
  { key: "home", href: "/dashboard", icon: Home },
  { key: "jobs", href: "/dashboard/bookings", icon: CalendarCheck, also: ["/dashboard/disputes"] },
  { key: "market", href: "/dashboard/marketplace", icon: Briefcase },
  { key: "messages", href: "/dashboard/messages", icon: MessageCircle },
  { key: "earnings", href: "/dashboard/earnings", icon: Wallet, also: ["/dashboard/setup/payout"] },
];

export function navItemsFor(role: NextRole): NextNavItem[] {
  return role === "welper" ? WELPER_NAV : CUSTOMER_NAV;
}

export function isNavItemActive(item: NextNavItem, pathname: string): boolean {
  const path = pathname.replace(/\/$/, "") || "/";
  if (item.href === "/dashboard") return path === "/dashboard";
  return [item.href, ...(item.also ?? [])].some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}
