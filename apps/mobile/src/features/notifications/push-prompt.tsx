import { useEffect, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { Banner, useToast } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { usePushPermission } from "@/push/use-push-permission";

const DISMISSED_KEY = "welpco.pushPromptDismissed";

/**
 * Asks for notification permission at a moment it obviously helps
 * (docs/mobile-phase-4-plan.md, P-D8b): after booking (customer) and on
 * Today (Welper). Hidden once permission was answered or "Not now" tapped.
 */
export function PushPrompt({ variant, name }: { variant: "customer" | "welper"; name?: string | null }) {
  const t = useTranslations("mobile.notifications.prompt");
  const toast = useToast();
  const { permission, request } = usePushPermission();
  const [dismissed, setDismissed] = useState<boolean | null>(null);

  useEffect(() => {
    SecureStore.getItemAsync(DISMISSED_KEY)
      .then((value) => setDismissed(value === "1"))
      .catch(() => setDismissed(false));
  }, []);

  if (permission !== "undetermined" || dismissed !== false) return null;

  const title =
    variant === "welper" ? t("welperTitle") : name ? t("customerTitle", { name }) : t("customerTitleFallback");

  return (
    <Banner
      tone="info"
      icon="notifications-outline"
      title={title}
      message={variant === "welper" ? t("welperMessage") : t("customerMessage")}
      actionLabel={t("turnOn")}
      onAction={() =>
        void request().then((result) => {
          if (result === "granted") toast.show({ message: t("enabledToast"), tone: "success", icon: "checkmark-circle" });
          else if (result === "denied") toast.show({ message: t("blockedToast"), tone: "info" });
        })
      }
      dismissLabel={t("notNow")}
      onDismiss={() => {
        setDismissed(true);
        void SecureStore.setItemAsync(DISMISSED_KEY, "1").catch(() => undefined);
      }}
    />
  );
}
