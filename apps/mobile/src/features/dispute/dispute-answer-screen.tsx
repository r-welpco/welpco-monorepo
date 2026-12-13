import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  BottomBar,
  Button,
  Callout,
  confirmAction,
  EmptyState,
  Heading,
  IconButton,
  Screen,
  Skeleton,
  SPACE,
  Text,
  TextArea,
  useToast,
} from "@welpco/ui-native";
import {
  canRespondToDispute,
  DISPUTE_RESPONSE_MAX,
  DISPUTE_RESPONSE_MIN,
  isDisputeAnswerClosedError,
} from "@welpco/api-client/services/dispute-service";
import { useAuth } from "@/auth/auth-context";
import { useBookingDispute, useRespondToDispute } from "@/data/bookings";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler } from "@/lib/errors";
import { submitBlocker } from "./dispute-form";
import { EvidenceFiles } from "./evidence-files";
import { evidencePayload, MAX_EVIDENCE } from "./evidence-queue";
import { EvidencePhotos } from "./evidence-photos";
import { useEvidence } from "./use-evidence";

/**
 * The other person's side of a problem report (modal): what was reported, one
 * message and up to 5 photos. Sent once; it can't be edited afterwards.
 */
export function DisputeAnswerScreen({ bookingId }: { bookingId: string }) {
  const t = useTranslations("mobile.dispute.answer");
  const tReport = useTranslations("mobile.dispute");
  const tPhotos = useTranslations("mobile.dispute.photos");
  const router = useRouter();
  const toast = useToast();
  const handleGuard = useAccountGuardHandler();
  const { account } = useAuth();
  const dispute = useBookingDispute(bookingId, true);
  const respond = useRespondToDispute(bookingId);
  const evidence = useEvidence();

  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | undefined>();
  const dirty = message.trim() !== "" || evidence.items.length > 0;
  const blocker = submitBlocker(evidence.items);
  const report = dispute.data ?? null;

  async function close() {
    if (dirty && !respond.isPending) {
      const discard = await confirmAction({
        title: t("discardTitle"),
        message: tReport("discardMessage"),
        confirmLabel: tReport("discard"),
        cancelLabel: tReport("keepEditing"),
        destructive: true,
      });
      if (!discard) return;
    }
    router.back();
  }

  async function handleSubmit() {
    if (!report || respond.isPending || blocker) return;
    if (message.trim().length < DISPUTE_RESPONSE_MIN) {
      setError(t("tooShort", { min: DISPUTE_RESPONSE_MIN }));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    try {
      await respond.mutateAsync({
        disputeId: report.id,
        params: { message, evidence: evidencePayload(evidence.items) },
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast.show({ message: t("sent"), tone: "success", icon: "checkmark-circle" });
      router.back();
    } catch (err) {
      if (handleGuard(err)) return;
      if (isDisputeAnswerClosedError(err)) {
        void dispute.refetch();
        toast.show({ message: t("closed"), tone: "danger" });
        return;
      }
      toast.show({ message: t("failed"), tone: "danger" });
    }
  }

  const header = (
    <View style={styles.topBar}>
      <Heading size="5" style={styles.title} numberOfLines={1}>
        {t("title")}
      </Heading>
      <IconButton icon="close" variant="surface" accessibilityLabel={tReport("close")} onPress={() => void close()} />
    </View>
  );

  // Swipe-to-dismiss would drop the draft silently; the close button asks first.
  const screenOptions = <Stack.Screen options={{ gestureEnabled: !dirty }} />;

  if (dispute.isPending) {
    return (
      <Screen header={header}>
        {screenOptions}
        <View style={styles.skeleton}>
          <Skeleton height={20} width="80%" />
          <Skeleton height={96} radius="large" />
          <Skeleton height={140} radius="large" />
        </View>
      </Screen>
    );
  }

  if (!report || !canRespondToDispute(report, account?.id)) {
    return (
      <Screen header={header}>
        {screenOptions}
        <EmptyState
          icon="chatbubble-ellipses-outline"
          title={t("closed")}
          actionLabel={tReport("close")}
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  return (
    <Screen
      header={header}
      footer={
        <BottomBar
          summary={
            blocker ? (
              <Text size="2" color="muted" align="center" accessibilityLiveRegion="polite">
                {blocker === "uploading" ? tReport("waitingForUploads") : tReport("fixFailedUploads")}
              </Text>
            ) : undefined
          }
        >
          <Button onPress={handleSubmit} loading={respond.isPending} disabled={!!blocker}>
            {t("submit")}
          </Button>
        </BottomBar>
      }
    >
      {screenOptions}
      <Text color="muted">{t("intro")}</Text>

      <Callout tone="warning" title={`${t("reportLabel")}: ${report.subject}`}>
        {report.description?.trim() || t("noDescription")}
      </Callout>
      <EvidenceFiles evidence={report.evidence} />

      <TextArea
        label={t("messageLabel")}
        required
        value={message}
        onChangeText={(value) => {
          setMessage(value);
          setError(undefined);
        }}
        placeholder={t("messagePlaceholder")}
        counter={tReport("charactersLeft", { count: DISPUTE_RESPONSE_MAX - message.length })}
        error={error}
        maxLength={DISPUTE_RESPONSE_MAX}
        lines={7}
      />

      <EvidencePhotos
        title={tPhotos("title")}
        description={tPhotos("description", { max: MAX_EVIDENCE })}
        items={evidence.items}
        onAdd={evidence.add}
        onRemove={evidence.remove}
        onRetry={evidence.retry}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", alignItems: "center", gap: SPACE["3"], paddingVertical: SPACE["2"] },
  title: { flex: 1 },
  skeleton: { gap: SPACE["4"] },
});
