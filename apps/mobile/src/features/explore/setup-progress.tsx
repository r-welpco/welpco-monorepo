import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import {
  normalizeCustomerSetupChecklist,
  type CustomerSetupChecklist,
  type CustomerSetupTaskId,
} from "@welpco/domain";
import {
  Icon,
  LIST_ICON_INSET,
  ListItem,
  ListSection,
  ProgressBar,
  SPACE,
  SectionHeader,
  Text,
  type IconName,
} from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { useSetupChecklist } from "@/data/profile";
import { useTranslations } from "@/i18n";

// Account routes are owned by the account feature; cast until typed routes include them.
const TASKS: Record<CustomerSetupTaskId, { icon: IconName; href: Href }> = {
  emailVerification: { icon: "mail-outline", href: "/verify-email" },
  optionalProfile: { icon: "home-outline", href: "/account/address" as Href },
  customerPayment: { icon: "card-outline", href: "/account/payment-methods" as Href },
};

/** Normalized checklist (email first, address required), or null while loading. */
export function useNormalizedSetup(): CustomerSetupChecklist | null {
  const { account } = useAuth();
  const { data } = useSetupChecklist();
  const emailVerified = account?.emailVerified === true;
  return useMemo(
    () => (data ? normalizeCustomerSetupChecklist(data as CustomerSetupChecklist, emailVerified) : null),
    [data, emailVerified],
  );
}

/**
 * "Finish setting up" until every step is done: verify email, home address,
 * payment method. Each open step links to the screen that completes it.
 */
export function SetupProgress() {
  const t = useTranslations("mobile.explore.setup");
  const router = useRouter();
  const setup = useNormalizedSetup();
  if (!setup) return null;
  const tasks = setup.setupTasks.filter((task) => task.id in TASKS);
  const done = tasks.filter((task) => task.completed).length;
  if (tasks.length === 0 || done === tasks.length) return null;
  const progress = t("progress", { done, total: tasks.length });

  return (
    <View style={styles.section}>
      <SectionHeader title={t("title")} />
      <ListSection separatorInset={LIST_ICON_INSET}>
        <View style={styles.summary}>
          <View style={styles.summaryText}>
            <Text size="2" color="muted" style={styles.flex}>
              {t("subtitle")}
            </Text>
            <Text size="2" weight="medium">
              {progress}
            </Text>
          </View>
          <ProgressBar
            value={done / tasks.length}
            accessibilityLabel={t("title")}
            accessibilityValueText={progress}
          />
        </View>
        {tasks.map((task) => {
          const meta = TASKS[task.id];
          return task.completed ? (
            <ListItem
              key={task.id}
              icon={meta.icon}
              iconColor="success"
              title={t(`tasks.${task.id}.title`)}
              subtitle={t("done")}
              trailing={<Icon name="checkmark-circle" size={20} color="success" />}
            />
          ) : (
            <ListItem
              key={task.id}
              icon={meta.icon}
              title={t(`tasks.${task.id}.title`)}
              subtitle={t(`tasks.${task.id}.subtitle`)}
              onPress={() => router.push(meta.href)}
            />
          );
        })}
      </ListSection>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACE["3"] },
  summary: { padding: SPACE["4"], gap: SPACE["3"] },
  summaryText: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  flex: { flex: 1 },
});
