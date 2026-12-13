import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import {
  USER_REPORT_REASONS,
  type UserReportReason,
} from "@welpco/api-client/services/user-safety-service";
import {
  Button,
  Card,
  Checkbox,
  ChoiceCard,
  ChoiceGroup,
  confirmAction,
  IconButton,
  ListItem,
  ListSection,
  PAGE_GUTTER,
  Sheet,
  SPACE,
  Text,
  TextArea,
  useToast,
  type IconButtonVariant,
} from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { useBlockedUsers, useBlockUser, useReportUser, useUnblockUser } from "@/data/safety";
import { useTranslations } from "@/i18n";
import { useErrorMessage } from "@/lib/errors";

const DETAILS_MAX = 2000;

/**
 * The "…" button next to another person: report them to Welpco, block them,
 * or undo a block. One sheet: the report form replaces the two rows.
 * `bookingId` ties a report to the booking it is about.
 */
export function PersonActionsButton({
  userId,
  name,
  bookingId,
  variant,
}: {
  userId: string | undefined;
  name: string;
  bookingId?: string;
  variant?: IconButtonVariant;
}) {
  const t = useTranslations("mobile.safety");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const { account } = useAuth();
  const blockedList = useBlockedUsers();
  const block = useBlockUser();
  const unblock = useUnblockUser();
  const report = useReportUser();

  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<UserReportReason>("harassment");
  const [details, setDetails] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(true);

  // Nothing to offer about your own account, or to a guest.
  if (!userId || !account || account.id === userId) return null;
  const blockedByMe = !!blockedList.data?.some((entry) => entry.userId === userId);

  function close() {
    setOpen(false);
    setReporting(false);
    setDetails("");
    setReason("harassment");
    setAlsoBlock(true);
  }

  async function handleBlock() {
    const ok = await confirmAction({
      title: t("blockTitle", { name }),
      message: t("blockMessage", { name }),
      confirmLabel: t("block"),
      cancelLabel: t("cancel"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await block.mutateAsync(userId!);
      toast.show({ message: t("blocked", { name }), tone: "success", icon: "checkmark-circle" });
      close();
    } catch (error) {
      toast.show({ message: errorMessage(error, t("failed")), tone: "danger" });
    }
  }

  async function handleUnblock() {
    try {
      await unblock.mutateAsync(userId!);
      toast.show({ message: t("unblocked", { name }), tone: "success", icon: "checkmark-circle" });
      close();
    } catch (error) {
      toast.show({ message: errorMessage(error, t("failed")), tone: "danger" });
    }
  }

  async function handleReport() {
    try {
      const result = await report.mutateAsync({
        userId: userId!,
        input: { reason, details, bookingId, alsoBlock: !blockedByMe && alsoBlock },
      });
      toast.show({
        message: result.blocked ? t("reportSentBlocked", { name }) : t("reportSent"),
        tone: "success",
        icon: "checkmark-circle",
      });
      close();
    } catch (error) {
      toast.show({ message: errorMessage(error, t("failed")), tone: "danger" });
    }
  }

  return (
    <>
      <IconButton
        icon="ellipsis-horizontal"
        variant={variant}
        accessibilityLabel={t("more", { name })}
        onPress={() => setOpen(true)}
      />
      <Sheet visible={open} onClose={close} title={t("sheetTitle", { name })} closeLabel={t("close")}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {reporting ? (
            <>
              <Card tone="accent">
                <Text color="onAccent">{t("reportLead", { name })}</Text>
              </Card>
              <ChoiceGroup accessibilityLabel={t("reasonLabel")}>
                {USER_REPORT_REASONS.map((value) => (
                  <ChoiceCard
                    key={value}
                    title={t(`reasons.${value}`)}
                    selected={reason === value}
                    onPress={() => setReason(value)}
                  />
                ))}
              </ChoiceGroup>
              <TextArea
                label={t("detailsLabel")}
                helper={t("detailsHelper")}
                value={details}
                onChangeText={setDetails}
                maxLength={DETAILS_MAX}
                lines={4}
              />
              {blockedByMe ? null : (
                <Checkbox checked={alsoBlock} onChange={setAlsoBlock} label={t("alsoBlock", { name })} />
              )}
              <View style={styles.actions}>
                <Button onPress={() => void handleReport()} loading={report.isPending}>
                  {t("reportSubmit")}
                </Button>
                <Button variant="ghost" color="neutral" onPress={() => setReporting(false)} disabled={report.isPending}>
                  {t("cancel")}
                </Button>
              </View>
            </>
          ) : (
            <ListSection>
              <ListItem
                icon="flag-outline"
                title={t("report")}
                subtitle={t("reportSubtitle")}
                onPress={() => setReporting(true)}
              />
              {blockedByMe ? (
                <ListItem
                  icon="arrow-undo-outline"
                  title={t("unblock")}
                  subtitle={t("unblockSubtitle")}
                  chevron={false}
                  disabled={unblock.isPending}
                  onPress={() => void handleUnblock()}
                />
              ) : (
                <ListItem
                  icon="ban-outline"
                  iconColor="danger"
                  title={t("block")}
                  subtitle={t("blockSubtitle")}
                  destructive
                  chevron={false}
                  disabled={block.isPending}
                  onPress={() => void handleBlock()}
                />
              )}
            </ListSection>
          )}
        </ScrollView>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: PAGE_GUTTER, gap: SPACE["4"] },
  actions: { gap: SPACE["2"], marginTop: SPACE["2"] },
});
