import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { Button, Callout, confirmAction, PAGE_GUTTER, Sheet, SPACE, TextArea, useToast } from "@welpco/ui-native";
import { useCancelJob } from "@/data/jobs";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";

const REASON_MAX = 500;

export interface CancelJobSheetProps {
  booking: BookingItem;
  customerName: string;
  visible: boolean;
  onClose: () => void;
}

/**
 * Cancel an accepted job: what happens (the customer is told and their hold
 * released; no fee for the Welper), an optional reason, then a destructive
 * confirmation.
 */
export function CancelJobSheet({ booking, customerName, visible, onClose }: CancelJobSheetProps) {
  const t = useTranslations("mobile.jobs.cancel");
  const format = useBookingFormat();
  const summary = [format.serviceName(booking), format.date(booking), format.timeRange(booking)].filter(Boolean).join(" · ");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const cancel = useCancelJob(booking.id);
  const [reason, setReason] = useState("");

  async function handleConfirm() {
    const ok = await confirmAction({
      title: t("confirmTitle"),
      message: [customerName, summary, t("confirmMessage")].join("\n\n"),
      confirmLabel: t("confirm"),
      cancelLabel: t("keep"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await cancel.mutateAsync({ reason: reason.trim() || undefined });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast.show({ message: t("success"), tone: "success", icon: "checkmark-circle" });
      setReason("");
      onClose();
    } catch (error) {
      if (handleGuard(error)) return;
      toast.show({ message: errorMessage(error, t("failed")), tone: "danger" });
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose} title={t("sheetTitle")} closeLabel={t("close")}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Callout tone="info" title={t("whatHappensTitle")}>
          {t("whatHappens", { name: customerName })}
        </Callout>
        <TextArea
          label={t("reasonLabel")}
          placeholder={t("reasonPlaceholder")}
          helper={t("reasonHelper")}
          value={reason}
          onChangeText={setReason}
          maxLength={REASON_MAX}
          lines={4}
        />
        <View style={styles.actions}>
          <Button color="danger" onPress={handleConfirm} loading={cancel.isPending}>
            {t("confirm")}
          </Button>
          <Button variant="ghost" color="neutral" onPress={onClose} disabled={cancel.isPending}>
            {t("keep")}
          </Button>
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { padding: PAGE_GUTTER, gap: SPACE["4"] },
  actions: { gap: SPACE["2"], marginTop: SPACE["2"] },
});
