"use client";

import { replaceTab } from "@/components/next/lib/replace-tab";
import { Suspense, useMemo } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, LifeBuoy, UserRound } from "lucide-react";
import { ListRow, ListSection, Page, PageHeader, Skeleton, TabPanel, Tabs } from "@/components/next/ui";
import { useDashboardSettingsLabels } from "@/lib/i18n/use-dashboard-labels";
import { useAuthStore } from "@/stores/authStore";
import { DeleteAccountPanel, EmailPanel, PasswordPanel } from "./account-panels";
import { BlockedPeoplePanel } from "./blocked-people-panel";
import { DesignSwitch } from "./design-switch";
import { NotificationPreferences } from "./notification-preferences";
import { PaymentPanel } from "./payment-panel";
import "./settings.css";

const CalendarSubscription = dynamic(() => import("./calendar-subscription"));
const SupportScreen = dynamic(() => import("./support-screen"));

const AppearancePanel = dynamic(
  () => import("./appearance-panel").then((mod) => ({ default: mod.AppearancePanel })),
  { ssr: false },
);

const PAGE_WIDTH = 1200;
const TAB_ID_PREFIX = "nx-settings";

type SettingsTab = "account" | "notifications" | "appearance" | "payment";

/** Same tabs and `?tab=` values as the classic screen; payment is customer-only. */
function visibleSettingsTabs(isCustomer: boolean): SettingsTab[] {
  const tabs: SettingsTab[] = ["account", "notifications", "appearance"];
  if (isCustomer) tabs.push("payment");
  return tabs;
}

function isSettingsTab(
  value: string | null,
  allowed: readonly SettingsTab[],
): value is SettingsTab {
  return value !== null && (allowed as readonly string[]).includes(value);
}

function SettingsContent() {
  const t = useTranslations("next.settings");
  const shell = useTranslations("next.shell");
  const help = useTranslations("dashboard.customerSupport");
  const { user } = useAuthStore();
  const searchParams = useSearchParams();

  const isCustomer = user?.role === "customer";
  const isWelper = user?.role === "welper";
  const settingsLabels = useDashboardSettingsLabels();

  const allowedTabs = useMemo(() => visibleSettingsTabs(!!isCustomer), [isCustomer]);

  const tabFromQuery = searchParams.get("tab");
  const activeTab = isSettingsTab(tabFromQuery, allowedTabs) ? tabFromQuery : "account";

  if (!user) {
    return (
      <Page maxWidth={PAGE_WIDTH}>
        <PageHeader
          title={settingsLabels.signInTitle}
          subtitle={settingsLabels.signInDescription}
        />
      </Page>
    );
  }

  if (tabFromQuery === "calendar") return <CalendarSubscription key={user.id} />;
  if (tabFromQuery === "support") {
    return <SupportScreen ticketId={searchParams.get("ticket")} />;
  }

  return (
    <Page maxWidth={activeTab === "account" ? 860 : PAGE_WIDTH}>
      <PageHeader
        title={settingsLabels.title}
        subtitle={isWelper ? settingsLabels.subtitleWelper : user.email}
      />

      <Tabs<SettingsTab>
        label={t("sectionsAria")}
        idPrefix={TAB_ID_PREFIX}
        value={activeTab}
        onChange={replaceTab}
        tabs={allowedTabs.map((tab) => ({ value: tab, label: settingsLabels.tabs[tab] }))}
      />

      {activeTab === "account" ? (
        <TabPanel idPrefix={TAB_ID_PREFIX} value="account">
          <ListSection>
            <ListRow leading={<UserRound />} title={isWelper ? shell("menu.profile") : help("profile")} href="/dashboard/profile" right={<ChevronRight />} />
            <ListRow leading={<CalendarDays />} title={t("subscription.title")} href="/dashboard/settings?tab=calendar" right={<ChevronRight />} />
            <ListRow leading={<LifeBuoy />} title={help("title")} detail={help("intro")}
              href="/dashboard/settings?tab=support" right={<ChevronRight />} />
          </ListSection>
          <details className="nx-account-panel">
            <summary>{help("security")}</summary>
            <EmailPanel email={user.email ?? ""} />
            <PasswordPanel />
          </details>
          <BlockedPeoplePanel />
          <details className="nx-account-panel">
            <summary>{settingsLabels.deleteAccount}</summary>
            <DeleteAccountPanel />
          </details>
        </TabPanel>
      ) : null}

      {activeTab === "notifications" ? (
        <TabPanel idPrefix={TAB_ID_PREFIX} value="notifications">
          <NotificationPreferences />
        </TabPanel>
      ) : null}

      {activeTab === "appearance" ? (
        <TabPanel idPrefix={TAB_ID_PREFIX} value="appearance">
          <AppearancePanel />
          <DesignSwitch />
        </TabPanel>
      ) : null}

      {isCustomer && activeTab === "payment" ? (
        <TabPanel idPrefix={TAB_ID_PREFIX} value="payment">
          <PaymentPanel />
        </TabPanel>
      ) : null}
    </Page>
  );
}

function SettingsFallback() {
  const { loadingAria } = useDashboardSettingsLabels();
  return (
    <Page maxWidth={PAGE_WIDTH}>
      <div role="status" aria-label={loadingAria} className="nx-col nx-gap-6">
        <Skeleton width={180} height={36} />
        <Skeleton width="60%" height={18} />
        <Skeleton height={320} style={{ borderRadius: 16 }} />
      </div>
    </Page>
  );
}

export function SettingsScreen() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <SettingsContent />
    </Suspense>
  );
}
