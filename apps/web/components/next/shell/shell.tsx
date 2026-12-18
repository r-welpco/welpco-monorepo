"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { Theme } from "@radix-ui/themes";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useUnreadConversationCount } from "@/lib/hooks/use-booking-chat";
import { ConfirmDialog } from "@/components/next/ui/dialog";
import { performClientSignOut } from "@/lib/auth/client-sign-out";
import { useDashboardUser, type DashboardServerUser } from "@/lib/hooks/use-dashboard-user";
import { useUnreadCount } from "@/lib/hooks/use-notifications";
import { useCustomerProfile, useWelperProfile } from "@/lib/hooks/use-profile";
import { useResolvedThemeAppearance } from "@/lib/hooks/use-resolved-theme-appearance";
import { useRoleSwitch } from "@/lib/hooks/use-role-switch";
import { useDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { NextFooter } from "./footer";
import { NextHeader } from "./header";
import type { NextRole } from "./nav";
import { NextBodyFont } from "../body-font";
import "../next.css";

export interface NextShellProps {
  children: React.ReactNode;
  user: DashboardServerUser & { accountType?: string };
}

/** Frame of the redesigned dashboard: top bar, page area, footer. */
export function NextShell({ children, user: serverUser }: NextShellProps) {
  const router = useRouter();
  const appearance = useResolvedThemeAppearance();
  const queryClient = useQueryClient();
  const { user } = useDashboardUser(serverUser);
  const role: NextRole = user.role === "welper" ? "welper" : "customer";
  const { data: customerProfile } = useCustomerProfile(user.id, role === "customer");
  const { data: welperProfile } = useWelperProfile(user.id, role === "welper");
  const { data: unread } = useUnreadCount();
  const unreadConversations = useUnreadConversationCount(user.id);
  const { locale, setLocale } = useDashboardLocale();
  const tRole = useTranslations("dashboard.nav.roleSwitch");
  const roleSwitch = useRoleSwitch({
    currentRole: role,
    serverAccountType: serverUser.accountType,
  });

  const displayName =
    role === "customer"
      ? [customerProfile?.firstName, customerProfile?.lastName]
          .filter(Boolean)
          .join(" ")
          .trim() ||
        user.name ||
        undefined
      : welperProfile?.displayName?.trim() || user.name || undefined;
  const photoUrl =
    (role === "customer" ? customerProfile?.photoUrl : welperProfile?.photoUrl) ||
    user.image ||
    undefined;

  const handleSignOut = useCallback(() => {
    void performClientSignOut({ callbackUrl: "/", queryClient });
  }, [queryClient]);

  const handleNavigate = useCallback((href: string) => router.push(href), [router]);

  return (
    // Nested theme: shared Radix widgets (dialogs, forms) pick up the rounder
    // controls of the redesign, including when they render in a portal.
    <Theme appearance={appearance} radius="large" hasBackground={false}>
    <div className="nx-root" data-ui="next" data-role={role}>
      <NextBodyFont />
      <NextHeader
        role={role}
        displayName={displayName}
        email={user.email}
        photoUrl={photoUrl}
        unreadCount={unread?.count ?? 0}
        unreadConversations={unreadConversations}
        locale={locale}
        onLocaleChange={setLocale}
        onNavigate={handleNavigate}
        onSignOut={handleSignOut}
        onRoleSwitch={roleSwitch.canSwitch ? roleSwitch.requestSwitch : undefined}
      />
      <main id="nx-main" tabIndex={-1} style={{ display: "flex", flexDirection: "column", flexGrow: 1, outline: "none" }}>
        {children}
      </main>
      <NextFooter />
      {roleSwitch.canSwitch ? (
        <ConfirmDialog
          open={roleSwitch.dialogOpen}
          onOpenChange={roleSwitch.setDialogOpen}
          title={tRole(roleSwitch.targetRole === "customer" ? "confirmToCustomerTitle" : "confirmToWelperTitle")}
          description={tRole(roleSwitch.targetRole === "customer" ? "confirmToCustomerBody" : "confirmToWelperBody")}
          confirmLabel={tRole("confirm")}
          cancelLabel={tRole("cancel")}
          pending={roleSwitch.isSwitching}
          onConfirm={roleSwitch.confirmSwitch}
        />
      ) : null}
    </div>
    </Theme>
  );
}
