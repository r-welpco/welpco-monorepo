"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Bell,
  BookOpen,
  Languages,
  LogOut,
  Repeat,
  Settings,
  Share2,
  User,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@welpco/ui/dropdown-menu";
import { MarketingLogo } from "@/components/features/marketing/shared/marketing-logo";
import { Avatar } from "@/components/next/ui";
import { isNavItemActive, navItemsFor, type NextRole } from "./nav";
import { NextSetupBanner } from "./setup-banner";

export interface NextHeaderProps {
  role: NextRole;
  displayName?: string;
  email: string;
  photoUrl?: string;
  unreadCount: number;
  /** Conversations with unread messages, shown on the Messages item. */
  unreadConversations: number;
  locale: "en" | "fr";
  onLocaleChange: (locale: "en" | "fr") => void;
  onNavigate: (href: string) => void;
  onSignOut: () => void;
  /** Present only for accounts that can act in both roles. */
  onRoleSwitch?: () => void;
}

export function NextHeader({
  role,
  displayName,
  email,
  photoUrl,
  unreadCount,
  unreadConversations,
  locale,
  onLocaleChange,
  onNavigate,
  onSignOut,
  onRoleSwitch,
}: NextHeaderProps) {
  const pathname = usePathname();
  const t = useTranslations("next.shell");
  const items = navItemsFor(role);
  const onNotifications = pathname.startsWith("/dashboard/notifications");
  /** Badge for a navigation item, or null when it has nothing to flag. */
  const badgeFor = (key: string) =>
    key === "messages" && unreadConversations > 0
      ? unreadConversations > 99
        ? "99+"
        : String(unreadConversations)
      : null;
  const navLabel = (key: string) => {
    const label = t(`nav.${role}.${key}`);
    return badgeFor(key) ? t("navUnread", { label, count: unreadConversations }) : undefined;
  };
  const bellLabel =
    unreadCount > 0 ? t("bellUnread", { count: unreadCount }) : t("bell");

  return (
    <>
      <a href="#nx-main" className="nx-sr nx-focusable">
        {t("skipToContent")}
      </a>
      <header className="nx-header">
        <NextSetupBanner role={role} />
        <div className="nx-header-inner">
          <Link href="/dashboard" className="nx-logo" aria-label={t("homeAria")}>
            <MarketingLogo height={28} variant="light" className="nx-only-light" />
            <MarketingLogo height={28} variant="footer" className="nx-only-dark" />
          </Link>
          <nav aria-label={t("mainNav")} className="nx-nav">
            {items.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                className="nx-nav-link"
                aria-current={isNavItemActive(item, pathname) ? "page" : undefined}
                aria-label={navLabel(item.key)}
              >
                {t(`nav.${role}.${item.key}`)}
                {badgeFor(item.key) ? (
                  <span className="nx-nav-badge" aria-hidden>
                    {badgeFor(item.key)}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
          <div className="nx-header-actions">
            <Link
              href="/dashboard/notifications"
              className="nx-icon-btn"
              aria-label={bellLabel}
              aria-current={onNotifications ? "page" : undefined}
            >
              <Bell size={20} aria-hidden />
              {unreadCount > 0 ? (
                <span className="nx-dot" aria-hidden>
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              ) : null}
            </Link>
            <DropdownMenu>
              <DropdownMenuTrigger>
                <button type="button" className="nx-avatar-btn" aria-label={t("accountMenu")}>
                  <Avatar src={photoUrl} name={displayName || email} size={40} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" size="2" style={{ minWidth: 240 }}>
                <DropdownMenuLabel style={{ height: "auto", padding: "8px 12px" }}>
                  <span className="nx-col" style={{ gap: 2 }}>
                    <span style={{ fontWeight: 600, color: "var(--gray-12)", fontSize: 15 }}>
                      {displayName || email}
                    </span>
                    <span style={{ fontSize: 13 }}>
                      {role === "welper" ? t("role.welper") : t("role.customer")}
                    </span>
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => onNavigate("/dashboard/profile")}>
                  <User size={16} aria-hidden /> {t("menu.profile")}
                </DropdownMenuItem>
                {role === "welper" ? (
                  <DropdownMenuItem onSelect={() => onNavigate("/dashboard/share")}>
                    <Share2 size={16} aria-hidden /> {t("menu.share")}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onSelect={() => onNavigate("/dashboard/settings")}>
                  <Settings size={16} aria-hidden /> {t("menu.settings")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onNavigate("/dashboard/guides")}>
                  <BookOpen size={16} aria-hidden /> {t("menu.guides")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => onLocaleChange(locale === "fr" ? "en" : "fr")}
                >
                  <Languages size={16} aria-hidden />{" "}
                  <span lang={locale === "fr" ? "en" : "fr"}>
                    {locale === "fr" ? "English" : "Français"}
                  </span>
                </DropdownMenuItem>
                {onRoleSwitch ? (
                  <DropdownMenuItem onSelect={onRoleSwitch}>
                    <Repeat size={16} aria-hidden />{" "}
                    {role === "welper" ? t("menu.toCustomer") : t("menu.toWelper")}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem color="red" onSelect={onSignOut}>
                  <LogOut size={16} aria-hidden /> {t("menu.signOut")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <nav aria-label={t("mainNav")} className="nx-mobile-nav">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              href={item.href}
              className="nx-mobile-nav-link"
              aria-current={isNavItemActive(item, pathname) ? "page" : undefined}
              aria-label={navLabel(item.key)}
            >
              <span className="nx-nav-icon">
                <Icon size={20} aria-hidden />
                {badgeFor(item.key) ? (
                  <span className="nx-nav-badge" aria-hidden>
                    {badgeFor(item.key)}
                  </span>
                ) : null}
              </span>
              {t(`nav.${role}.${item.key}`)}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
