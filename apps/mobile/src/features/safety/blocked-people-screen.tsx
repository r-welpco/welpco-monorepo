import { useMemo } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  Button,
  EmptyState,
  Heading,
  IconButton,
  ListItem,
  ListSection,
  Screen,
  SPACE,
  Text,
  useTheme,
  useToast,
} from "@welpco/ui-native";
import { useBlockedUsers, useUnblockUser } from "@/data/safety";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { useErrorMessage } from "@/lib/errors";

/** Account → Blocked people: who this user has blocked, each with Unblock. */
export function BlockedPeopleScreen() {
  const t = useTranslations("mobile.safety");
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const { colors } = useTheme();
  const locale = useLocale();
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(dateLocale(locale), { dateStyle: "medium" }), [locale]);
  const blocked = useBlockedUsers();
  const unblock = useUnblockUser();

  function handleUnblock(userId: string, name: string) {
    unblock.mutate(userId, {
      onSuccess: () => toast.show({ message: t("unblocked", { name }), tone: "success", icon: "checkmark-circle" }),
      onError: (error) => toast.show({ message: errorMessage(error, t("failed")), tone: "danger" }),
    });
  }

  let body;
  if (blocked.isPending) {
    body = <ActivityIndicator color={colors.roles.primary[9]} />;
  } else if (blocked.isError) {
    body = (
      <EmptyState
        icon="cloud-offline-outline"
        title={t("listError")}
        actionLabel={t("retry")}
        onAction={() => void blocked.refetch()}
      />
    );
  } else if (blocked.data.length === 0) {
    body = <EmptyState icon="shield-checkmark-outline" title={t("listEmpty")} />;
  } else {
    body = (
      <ListSection>
        {blocked.data.map((person) => {
          const name = person.name || t("unnamed");
          return (
            <ListItem
              key={person.userId}
              title={name}
              subtitle={t("blockedOn", { date: dateFormat.format(new Date(person.blockedAt)) })}
              trailing={
                <Button
                  size="2"
                  variant="soft"
                  color="neutral"
                  accessibilityLabel={t("unblockLabel", { name })}
                  loading={unblock.isPending && unblock.variables === person.userId}
                  onPress={() => handleUnblock(person.userId, name)}
                >
                  {t("unblock")}
                </Button>
              }
            />
          );
        })}
      </ListSection>
    );
  }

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
          {t("listTitle")}
        </Heading>
        <Text color="muted">{t("listIntro")}</Text>
      </View>
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", alignItems: "center" },
  titles: { gap: SPACE[2] },
});
