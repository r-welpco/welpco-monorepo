import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import {
  buildWelperSetupGroupedView,
  normalizeWelperSetupChecklist,
  type WelperSetupGroupedView,
  type WelperSetupTask,
  type WelperSetupTaskId,
} from "@welpco/domain";
import {
  Button,
  Icon,
  LIST_ICON_INSET,
  ListItem,
  ListSection,
  ProgressBar,
  SectionHeader,
  SPACE,
  Text,
  useToast,
  useTheme,
  type IconName,
} from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { useWelperChecklist } from "@/data/welper";
import { useTranslations } from "@/i18n";
import { setupTaskTarget } from "./checklist";
import { useOpenWebPath } from "./in-app-browser";

const TASK_ICONS: Record<WelperSetupTaskId, IconName> = {
  emailVerification: "mail-outline",
  optionalProfile: "camera-outline",
  welperServiceArea: "map-outline",
  welperOffering: "pricetags-outline",
  welperAvailability: "calendar-outline",
  welperGuardian: "people-outline",
  welperPayout: "wallet-outline",
  welperBackgroundCheck: "shield-checkmark-outline",
};

/** Normalized and grouped checklist (email first, photo required), or null while loading. */
export function useWelperSetup(): { groups: WelperSetupGroupedView | null; discoverable: boolean | null; query: ReturnType<typeof useWelperChecklist> } {
  const { account } = useAuth();
  const query = useWelperChecklist();
  const emailVerified = account?.emailVerified === true;
  const { data } = query;
  const derived = useMemo(() => {
    if (!data) return { groups: null, discoverable: null };
    const normalized = normalizeWelperSetupChecklist(data, emailVerified);
    return { groups: buildWelperSetupGroupedView(normalized.setupTasks), discoverable: normalized.discoverable };
  }, [data, emailVerified]);
  return { ...derived, query };
}

/** Opens a task: a native screen, or the web dashboard tab in the in-app browser (W-D6). */
function useOpenTask(onReturn: () => void) {
  const router = useRouter();
  const openWebPath = useOpenWebPath();
  const toast = useToast();
  const t = useTranslations("mobile.welperShell.account");
  return async (task: WelperSetupTask) => {
    const target = setupTaskTarget(task);
    if (target.kind === "native") {
      router.push(target.href as Href);
      return;
    }
    try {
      await openWebPath(target.path);
    } catch {
      toast.show({ message: t("openFailed"), tone: "danger" });
    }
    onReturn();
  };
}

function TaskRow({
  task,
  onOpen,
  hint,
}: {
  task: WelperSetupTask;
  onOpen: (task: WelperSetupTask) => void;
  hint?: boolean;
}) {
  const t = useTranslations("mobile.welperShell.today.setup");
  const tLabels = useTranslations("dashboard.setup.taskLabels");
  const title = tLabels(task.id);
  if (task.completed) {
    return (
      <ListItem
        icon={TASK_ICONS[task.id]}
        iconColor="success"
        title={title}
        subtitle={t("done")}
        trailing={<Icon name="checkmark-circle" size={20} color="success" />}
      />
    );
  }
  const external = setupTaskTarget(task).kind === "web";
  return (
    <ListItem
      icon={TASK_ICONS[task.id]}
      iconColor={hint ? "neutral" : "primary"}
      title={title}
      subtitle={t(`tasks.${task.id}`)}
      trailing={external ? <Icon name="open-outline" size={18} color="muted" /> : undefined}
      chevron={!external}
      onPress={() => onOpen(task)}
      accessibilityHint={external ? t("opensWeb") : undefined}
    />
  );
}

/**
 * Setup on Today. `goLive`: the required steps with progress, until done.
 * `recommended`: payout and background check, once live.
 */
export function WelperSetupCard({ part, onReturn }: { part: "goLive" | "recommended"; onReturn: () => void }) {
  const { colors } = useTheme();
  const t = useTranslations("mobile.welperShell.today.setup");
  const tSetup = useTranslations("dashboard.setup");
  const { groups, query } = useWelperSetup();
  const openTask = useOpenTask(onReturn);

  if (!groups) {
    if (part === "goLive" && query.isError) {
      return (
        <View style={styles.error}>
          <Text size="2" color="muted" style={styles.flex}>
            {t("loadError")}
          </Text>
          <Button size="2" variant="soft" onPress={() => void query.refetch()}>
            {t("retry")}
          </Button>
        </View>
      );
    }
    return null;
  }

  if (part === "goLive") {
    const { goLive } = groups;
    if (groups.sectionAComplete || goLive.totalCount === 0) return null;
    const progress = tSetup("progress", { done: goLive.completedCount, total: goLive.totalCount });
    return (
      <View style={styles.section}>
        <SectionHeader title={t("title")} />
        <ListSection separatorInset={LIST_ICON_INSET}>
          <View style={[styles.summary, { backgroundColor: colors.roles.primary[2] }]}>
            <Text size="2" color="muted">
              {t("subtitle")}
            </Text>
            <Text size="2" weight="semibold" color="primary">
              {progress}
            </Text>
            <ProgressBar
              value={goLive.completedCount / goLive.totalCount}
              accessibilityLabel={t("progressLabel")}
              accessibilityValueText={progress}
            />
          </View>
          {goLive.tasks.map((task) => (
            <TaskRow key={task.id} task={task} onOpen={(item) => void openTask(item)} />
          ))}
        </ListSection>
      </View>
    );
  }

  if (!groups.sectionAComplete) return null;
  const pending = [...(groups.payout?.tasks ?? []), ...(groups.trust?.tasks ?? [])].filter((task) => !task.completed);
  if (pending.length === 0) return null;
  return (
    <View style={styles.section}>
      <SectionHeader title={t("recommendedTitle")} />
      <ListSection separatorInset={LIST_ICON_INSET}>
        {pending.map((task) => (
          <TaskRow key={task.id} task={task} onOpen={(item) => void openTask(item)} hint />
        ))}
      </ListSection>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACE["3"] },
  summary: { padding: SPACE["4"], gap: SPACE["3"] },
  error: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  flex: { flex: 1 },
});
