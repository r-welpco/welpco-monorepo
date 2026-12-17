"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Bell,
  BookOpen,
  LifeBuoy,
  Languages,
  LogOut,
  Repeat,
  Settings,
  Share2,
  User,
} from "lucide-react";
import { Menu, MenuHeader, MenuItem, MenuSeparator } from "@/components/next/ui/menu";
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
  const help = useTranslations("dashboard.customerSupport");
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
            <Menu
              align="end"
              minWidth={248}
              trigger={
                <button type="button" className="nx-avatar-btn" aria-label={t("accountMenu")}>
                  <Avatar src={photoUrl} name={displayName || email} size={40} />
                </button>
              }
            >
              <MenuHeader
                title={displayName || email}
                detail={role === "welper" ? t("role.welper") : t("role.customer")}
              />
              <MenuSeparator />
              <MenuItem icon={<User size={18} />} onSelect={() => onNavigate("/dashboard/profile")}>
                {t("menu.profile")}
              </MenuItem>
              {role === "welper" ? (
                <MenuItem icon={<Share2 size={18} />} onSelect={() => onNavigate("/dashboard/share")}>
                  {t("menu.share")}
                </MenuItem>
              ) : null}
              <MenuItem icon={<Settings size={18} />} onSelect={() => onNavigate("/dashboard/settings")}>
                {t("menu.settings")}
              </MenuItem>
              {role === "customer" && (
                <MenuItem icon={<LifeBuoy size={18} />} onSelect={() => onNavigate("/dashboard/settings?tab=support")}>
                  {help("title")}
                </MenuItem>
              )}
              <MenuItem icon={<BookOpen size={18} />} onSelect={() => onNavigate("/dashboard/guides")}>
                {t("menu.guides")}
              </MenuItem>
              <MenuItem
                icon={<Languages size={18} />}
                onSelect={() => onLocaleChange(locale === "fr" ? "en" : "fr")}
              >
                <span lang={locale === "fr" ? "en" : "fr"}>{locale === "fr" ? "English" : "Français"}</span>
              </MenuItem>
              {onRoleSwitch ? (
                <MenuItem icon={<Repeat size={18} />} onSelect={onRoleSwitch}>
                  {role === "welper" ? t("menu.toCustomer") : t("menu.toWelper")}
                </MenuItem>
              ) : null}
              <MenuSeparator />
              <MenuItem tone="danger" icon={<LogOut size={18} />} onSelect={onSignOut}>
                {t("menu.signOut")}
              </MenuItem>
            </Menu>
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
