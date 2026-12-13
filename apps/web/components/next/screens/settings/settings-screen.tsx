"use client";

import { Suspense, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Page, PageHeader, Skeleton, TabPanel, Tabs } from "@/components/next/ui";
import { useDashboardSettingsLabels } from "@/lib/i18n/use-dashboard-labels";
import { useAuthStore } from "@/stores/authStore";
import { DeleteAccountPanel, EmailPanel, PasswordPanel } from "./account-panels";
import { BlockedPeoplePanel } from "./blocked-people-panel";
import { DesignSwitch } from "./design-switch";
import { NotificationPreferences } from "./notification-preferences";
import { PaymentPanel } from "./payment-panel";
import "./settings.css";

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
  const { user } = useAuthStore();
  const searchParams = useSearchParams();

  const isCustomer = user?.role === "customer";
  const isWelper = user?.role === "welper";
  const settingsLabels = useDashboardSettingsLabels();

  const allowedTabs = useMemo(() => visibleSettingsTabs(!!isCustomer), [isCustomer]);

  // Deep links (`?tab=payment`, `?tab=appearance`, ...) pick the tab until the
  // visitor chooses one. Resolved on every render rather than captured once,
  // because the role (and so the payment tab) can arrive after the first render.
  const tabFromQuery = searchParams.get("tab");
  const [selectedTab, setSelectedTab] = useState<SettingsTab | null>(null);
  const activeTab: SettingsTab =
    selectedTab && allowedTabs.includes(selectedTab)
      ? selectedTab
      : isSettingsTab(tabFromQuery, allowedTabs)
        ? tabFromQuery
        : "account";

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

  return (
    <Page maxWidth={PAGE_WIDTH}>
      <PageHeader
        title={settingsLabels.title}
        subtitle={isWelper ? settingsLabels.subtitleWelper : settingsLabels.subtitle}
      />

      <Tabs<SettingsTab>
        label={t("sectionsAria")}
        idPrefix={TAB_ID_PREFIX}
        value={activeTab}
        onChange={setSelectedTab}
        tabs={allowedTabs.map((tab) => ({ value: tab, label: settingsLabels.tabs[tab] }))}
      />

      {activeTab === "account" ? (
        <TabPanel idPrefix={TAB_ID_PREFIX} value="account">
          <EmailPanel email={user.email ?? ""} />
          <PasswordPanel />
          <BlockedPeoplePanel />
          <DeleteAccountPanel />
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
