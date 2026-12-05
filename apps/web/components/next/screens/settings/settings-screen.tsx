"use client";

import { Suspense, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { Dialog, DialogContentRaw } from "@welpco/ui/dialog";
import { AccountDeletionForm } from "@welpco/ui/platform/user-management/account-deletion-form";
import { EmailUpdateForm } from "@welpco/ui/platform/user-management/email-update-form";
import { PasswordChangeForm } from "@welpco/ui/platform/user-management/password-change-form";
import { EmailVerificationRequiredDialog } from "@/components/features/dashboard/email-verification-required-dialog";
import { CustomerPaymentSettings } from "@/components/features/payments/customer-payment-settings";
import { SmsNotificationSettings } from "@/components/features/settings/sms-notification-settings";
import {
  Btn,
  Callout,
  Card,
  Page,
  PageHeader,
  Skeleton,
  TabPanel,
  Tabs,
} from "@/components/next/ui";
import { UiVersionSwitch } from "@/components/shared/ui-version-switch";
import { EmailVerificationRequiredError } from "@/lib/api/client";
import { performClientSignOut } from "@/lib/auth/client-sign-out";
import { useBookableAction } from "@/lib/hooks/use-bookable-action";
import {
  useChangePassword,
  useDeleteAccount,
  useUpdateEmail,
} from "@/lib/hooks/use-settings";
import {
  useDashboardSettingsFormLabels,
  useDashboardSettingsLabels,
} from "@/lib/i18n/use-dashboard-labels";
import { useAuthStore } from "@/stores/authStore";
import "./settings.css";

const AppearancePanel = dynamic(
  () => import("./appearance-panel").then((mod) => ({ default: mod.AppearancePanel })),
  { ssr: false },
);

const PAGE_WIDTH = 860;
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

function errorMessage(error: unknown): string | undefined {
  return error instanceof Error && error.message ? error.message : undefined;
}

function SettingsContent() {
  const t = useTranslations("next.settings");
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const searchParams = useSearchParams();

  const changePasswordMutation = useChangePassword();
  const updateEmailMutation = useUpdateEmail();
  const deleteAccountMutation = useDeleteAccount();
  // Email change is gated on a verified email by the BFF; this opens the
  // verification dialog instead of surfacing a bare 403.
  const bookable = useBookableAction();
  const isLoading =
    changePasswordMutation.isPending ||
    updateEmailMutation.isPending ||
    deleteAccountMutation.isPending;

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const isCustomer = user?.role === "customer";
  const isWelper = user?.role === "welper";
  const settingsLabels = useDashboardSettingsLabels();
  const formLabels = useDashboardSettingsFormLabels();

  const emailFormLabels = {
    title: formLabels.emailTitle,
    description: formLabels.emailDescription,
    emailLabel: formLabels.emailLabel,
    emailPlaceholder: formLabels.emailPlaceholder,
    hint: formLabels.emailHint,
    submit: formLabels.emailSubmit,
    submitting: formLabels.emailSubmitting,
    validation: formLabels.emailValidation,
  };
  const passwordFormLabels = {
    title: formLabels.passwordTitle,
    description: formLabels.passwordDescription,
    currentPassword: formLabels.passwordCurrent,
    newPassword: formLabels.passwordNew,
    confirmPassword: formLabels.passwordConfirm,
    currentPasswordPlaceholder: formLabels.passwordCurrentPlaceholder,
    newPasswordPlaceholder: formLabels.passwordNewPlaceholder,
    confirmPasswordPlaceholder: formLabels.passwordConfirmPlaceholder,
    passwordStrength: formLabels.passwordStrength,
    passwordStrengthWeak: formLabels.passwordStrengthWeak,
    passwordStrengthMedium: formLabels.passwordStrengthMedium,
    passwordStrengthStrong: formLabels.passwordStrengthStrong,
    submit: formLabels.passwordSubmit,
    submitting: formLabels.passwordSubmitting,
    validation: formLabels.passwordValidation,
  };
  const accountDeletionLabels = {
    title: formLabels.deleteTitle,
    description: formLabels.deleteDescription,
    whatHappensTitle: formLabels.deleteWhatHappensTitle,
    bulletSignedOut: formLabels.deleteBulletSignedOut,
    bulletBookings: formLabels.deleteBulletBookings,
    bulletMessages: formLabels.deleteBulletMessages,
    bulletReviews: formLabels.deleteBulletReviews,
    supportNote: formLabels.deleteSupportNote,
    reasonLabel: formLabels.deleteReasonLabel,
    reasonPlaceholder: formLabels.deleteReasonPlaceholder,
    feedbackLabel: formLabels.deleteFeedbackLabel,
    feedbackPlaceholder: formLabels.deleteFeedbackPlaceholder,
    confirmLabel: formLabels.deleteConfirmLabel,
    confirmPlaceholder: formLabels.deleteConfirmPlaceholder,
    submit: formLabels.deleteSubmit,
    submitting: formLabels.deleteSubmitting,
    cancel: formLabels.deleteCancel,
    reasons: formLabels.deleteReasons,
    validation: formLabels.deleteValidation,
  };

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

  const handleUpdateEmail = async (values: { email: string }) => {
    setSuccessMessage(null);
    try {
      await bookable.run(() => updateEmailMutation.mutateAsync({ email: values.email }));
      setSuccessMessage(settingsLabels.emailUpdated);
    } catch (err) {
      // `bookable.run` already opened the verification dialog.
      if (err instanceof EmailVerificationRequiredError) return;
      throw err;
    }
  };

  const handleUpdatePassword = async (values: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => {
    setSuccessMessage(null);
    await changePasswordMutation.mutateAsync({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    });
    setSuccessMessage(settingsLabels.passwordUpdated);
  };

  const handleDeleteAccount = async () => {
    await deleteAccountMutation.mutateAsync();
    void performClientSignOut({ callbackUrl: "/", queryClient });
  };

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

  const hasAccountError = !!(updateEmailMutation.error || changePasswordMutation.error);

  return (
    <Page maxWidth={PAGE_WIDTH}>
      <EmailVerificationRequiredDialog
        open={bookable.dialogOpen}
        onOpenChange={bookable.setDialogOpen}
        email={bookable.email}
        pending={bookable.resendPending}
        onResend={bookable.resend}
      />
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
          {successMessage ? (
            <Callout tone="green" role="status">
              {successMessage}
            </Callout>
          ) : null}
          {hasAccountError ? (
            <Callout tone="red" role="alert">
              {errorMessage(updateEmailMutation.error) ||
                errorMessage(changePasswordMutation.error) ||
                settingsLabels.genericError}
            </Callout>
          ) : null}

          <div className="nx-col nx-gap-6 nx-settings-shared">
            <EmailUpdateForm
              defaultEmail={user.email || ""}
              loading={isLoading}
              onSubmit={handleUpdateEmail}
              labels={emailFormLabels}
            />
            <PasswordChangeForm
              loading={isLoading}
              onSubmit={handleUpdatePassword}
              labels={passwordFormLabels}
            />
          </div>

          <Card className="nx-card-pad" aria-labelledby="nx-settings-delete-title">
            <h2 id="nx-settings-delete-title" className="nx-h2 nx-settings-danger-title">
              <Trash2 size={18} aria-hidden />
              {settingsLabels.deleteAccount}
            </h2>
            <p className="nx-muted" style={{ margin: 0 }}>
              {settingsLabels.deleteDescription}
            </p>
            <Btn
              variant="danger"
              onClick={() => setShowDeleteDialog(true)}
              style={{ alignSelf: "flex-start" }}
            >
              {settingsLabels.deleteButton}
            </Btn>
          </Card>
        </TabPanel>
      ) : null}

      {activeTab === "notifications" ? (
        <TabPanel idPrefix={TAB_ID_PREFIX} value="notifications">
          <div className="nx-settings-shared">
            <SmsNotificationSettings />
          </div>
        </TabPanel>
      ) : null}

      {activeTab === "appearance" ? (
        <TabPanel idPrefix={TAB_ID_PREFIX} value="appearance">
          <AppearancePanel />
          <div className="nx-settings-shared">
            <UiVersionSwitch />
          </div>
        </TabPanel>
      ) : null}

      {isCustomer && activeTab === "payment" ? (
        <TabPanel idPrefix={TAB_ID_PREFIX} value="payment">
          <div className="nx-settings-shared">
            <CustomerPaymentSettings
              labels={{
                title: settingsLabels.paymentTitle,
                description: settingsLabels.paymentDescription,
                ...settingsLabels.paymentMethods,
              }}
            />
          </div>
        </TabPanel>
      ) : null}

      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContentRaw maxWidth="640px">
          <AccountDeletionForm
            labels={accountDeletionLabels}
            loading={isLoading}
            onSubmit={async () => {
              await handleDeleteAccount();
              setShowDeleteDialog(false);
            }}
            onCancel={() => setShowDeleteDialog(false)}
          />
        </DialogContentRaw>
      </Dialog>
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
