import { Linking, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import type { NotificationPreferenceItem } from "@welpco/api-client/services/notification-service";
import {
  Banner,
  Button,
  Callout,
  Heading,
  IconButton,
  LIST_ICON_INSET,
  ListItem,
  ListSection,
  Screen,
  SkeletonListItem,
  SPACE,
  Text,
  Toggle,
  useToast,
  type IconName,
} from "@welpco/ui-native";
import { useNotificationPreferences, useSetNotificationPreference, type PreferenceChannel } from "@/data/notifications";
import { useTranslations } from "@/i18n";
import { usePushPermission } from "@/push/use-push-permission";

/** Categories shown, in order (docs/mobile-phase-4-plan.md, P-D9). */
const PUSH_CATEGORIES = ["booking", "message", "payment", "review", "dispute", "job"] as const;
/** Same set as web's SMS settings (`SMS_CAPABLE_CATEGORIES`). */
const SMS_CATEGORIES = ["booking", "payment", "dispute", "job"] as const;
type Category = (typeof PUSH_CATEGORIES)[number];

const ICONS: Record<Category, IconName> = {
  booking: "calendar-outline",
  message: "chatbubble-outline",
  payment: "card-outline",
  review: "star-outline",
  dispute: "alert-circle-outline",
  job: "briefcase-outline",
};

/**
 * Account → Notifications: the phone's permission, then per-category push,
 * text-message and email switches that save immediately.
 */
export function NotificationSettingsScreen() {
  const t = useTranslations("mobile.notifications.settings");
  const router = useRouter();
  const toast = useToast();
  const prefs = useNotificationPreferences();
  const setPref = useSetNotificationPreference();
  const { permission, request } = usePushPermission();

  const byCategory = new Map<string, NotificationPreferenceItem>((prefs.data ?? []).map((row) => [row.category, row]));
  const value = (category: Category, channel: PreferenceChannel) => byCategory.get(category)?.[channel] ?? true;

  const toggle = (category: Category, channel: PreferenceChannel, next: boolean) => {
    setPref.mutate(
      { category, [channel]: next },
      { onError: () => toast.show({ message: t("saveFailed"), tone: "danger" }) },
    );
  };

  // The whole row is the switch (one target for touch and VoiceOver); the
  // Switch inside only shows the state.
  const row = (category: Category, channel: PreferenceChannel) => {
    const label = t(`category.${category}`);
    const on = value(category, channel);
    return (
      <Pressable
        key={`${channel}-${category}`}
        onPress={() => toggle(category, channel, !on)}
        accessibilityRole="switch"
        accessibilityState={{ checked: on }}
        accessibilityLabel={label}
        accessibilityHint={t(`categoryHint.${category}`)}
      >
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <ListItem
            icon={ICONS[category]}
            title={label}
            subtitle={t(`categoryHint.${category}`)}
            trailing={
<Toggle value={on} accessibilityLabel={label} />
            }
          />
        </View>
      </Pressable>
    );
  };

  return (
    <Screen
      header={
        <View style={styles.topBar}>
          <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={() => router.back()} />
        </View>
      }
    >
      <View style={styles.titles}>
        <Heading size="7" accessibilityRole="header">
          {t("title")}
        </Heading>
        <Text color="muted">{t("intro")}</Text>
      </View>

      {permission === "undetermined" ? (
        <Banner
          tone="info"
          icon="notifications-outline"
          title={t("permission.offTitle")}
          message={t("permission.offMessage")}
          actionLabel={t("permission.turnOn")}
          onAction={() => void request()}
        />
      ) : permission === "denied" ? (
        <Banner
          tone="warning"
          icon="notifications-off-outline"
          title={t("permission.offTitle")}
          message={t("permission.deniedMessage")}
          actionLabel={t("permission.openSettings")}
          onAction={() => void Linking.openSettings()}
        />
      ) : permission === "granted" ? (
        <ListSection>
          <ListItem icon="checkmark-circle" title={t("permission.onTitle")} subtitle={t("permission.onMessage")} />
        </ListSection>
      ) : null}

      {prefs.isPending ? (
        <View accessibilityLabel={t("loading")} accessibilityState={{ busy: true }}>
          {[0, 1, 2, 3].map((i) => (
            <SkeletonListItem key={i} />
          ))}
        </View>
      ) : prefs.isError ? (
        <View style={styles.error}>
          <Callout tone="danger">{t("loadError")}</Callout>
          <Button variant="soft" onPress={() => void prefs.refetch()}>
            {t("retry")}
          </Button>
        </View>
      ) : (
        <>
          <ListSection header={t("pushHeader")} separatorInset={LIST_ICON_INSET}>
            {PUSH_CATEGORIES.map((category) => row(category, "pushEnabled"))}
          </ListSection>
          <ListSection header={t("smsHeader")} footer={t("smsFooter")} separatorInset={LIST_ICON_INSET}>
            {SMS_CATEGORIES.map((category) => row(category, "smsEnabled"))}
          </ListSection>
          <ListSection header={t("emailHeader")} footer={t("emailFooter")} separatorInset={LIST_ICON_INSET}>
            {PUSH_CATEGORIES.map((category) => row(category, "emailEnabled"))}
          </ListSection>
          <Callout tone="info">{t("alwaysSent")}</Callout>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", alignItems: "center" },
  titles: { gap: SPACE[2] },
  error: { gap: SPACE[3] },
});
