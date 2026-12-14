import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { Button, Callout, confirmAction, PAGE_GUTTER, Sheet, SPACE, TextArea, useToast } from "@welpco/ui-native";
import { useCancelBooking } from "@/data/bookings";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import { isLateCancellation } from "./schedule";

const REASON_MAX = 500;

export interface CancelSheetProps {
  booking: BookingItem;
  welperName: string;
  visible: boolean;
  onClose: () => void;
}

/**
 * Cancel flow: what it costs (free vs. late fee within 24 h of the start),
 * an optional reason, then a destructive confirmation.
 */
export function CancelSheet({ booking, welperName, visible, onClose }: CancelSheetProps) {
  const t = useTranslations("mobile.bookings.cancel");
  const format = useBookingFormat();
  const summary = [format.serviceName(booking), format.date(booking), format.timeRange(booking)].filter(Boolean).join(" · ");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const cancel = useCancelBooking(booking.id);
  const [reason, setReason] = useState("");
  // Evaluated when the sheet renders, i.e. when the customer is deciding.
  const late = isLateCancellation(booking);
  const hasHold = (booking.totalPrice ?? 0) > 0 && booking.status !== "pending";

  async function handleConfirm() {
    const ok = await confirmAction({
      title: t("confirmTitle"),
      message: [summary, late ? t("confirmMessageLate", { name: welperName }) : t("confirmMessage", { name: welperName })].join("\n\n"),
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
        {late ? (
          <Callout tone="warning" title={t("lateTitle")}>
            {t("lateMessage")}
          </Callout>
        ) : hasHold ? (
          <Callout tone="info" title={t("freeTitle")}>
            {t("freeMessage")}
          </Callout>
        ) : null}
        <TextArea
          label={t("reasonLabel")}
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
  content: { padding: PAGE_GUTTER, gap: SPACE["5"], paddingBottom: SPACE["7"] },
  actions: { gap: SPACE["3"], marginTop: SPACE["1"] },
});
