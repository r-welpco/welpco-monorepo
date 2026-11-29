import { useCallback, useState } from "react";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { confirmAction, useToast } from "@welpco/ui-native";
import type { ActingMode } from "@/auth/acting-role";
import { useAuth } from "@/auth/auth-context";
import { useEnsureCustomerProfile } from "@/data/welper";
import { useTranslations } from "@/i18n";
import { useErrorMessage } from "@/lib/errors";

/**
 * Switch a Welper account between Welper and customer mode (W-D2), with the
 * web dashboard's confirmation copy. Entering customer mode first makes sure
 * the customer profile exists; then the stored mode flips (which clears the
 * query cache) and the index route sends the person to the new tabs.
 */
export function useRoleSwitch(failedMessage: string) {
  const t = useTranslations("dashboard.nav.roleSwitch");
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const { canSwitchMode, switchMode } = useAuth();
  const ensureCustomerProfile = useEnsureCustomerProfile();
  const [switching, setSwitching] = useState(false);

  const switchTo = useCallback(
    async (next: ActingMode) => {
      if (!canSwitchMode || switching) return;
      const toCustomer = next === "customer";
      const ok = await confirmAction({
        title: toCustomer ? t("confirmToCustomerTitle") : t("confirmToWelperTitle"),
        message: toCustomer ? t("confirmToCustomerBody") : t("confirmToWelperBody"),
        confirmLabel: t("confirm"),
        cancelLabel: t("cancel"),
      });
      if (!ok) return;
      setSwitching(true);
      try {
        if (toCustomer) await ensureCustomerProfile.mutateAsync();
        await switchMode(next);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        router.replace("/");
      } catch (error) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        toast.show({ message: errorMessage(error, failedMessage), tone: "danger" });
      } finally {
        setSwitching(false);
      }
    },
    [canSwitchMode, ensureCustomerProfile, errorMessage, failedMessage, router, switchMode, switching, t, toast],
  );

  return { switchTo, switching, canSwitchMode };
}
