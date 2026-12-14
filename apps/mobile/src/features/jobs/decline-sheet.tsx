import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { Button, Callout, PAGE_GUTTER, Sheet, SPACE, Text, TextArea } from "@welpco/ui-native";
import { jobSummary, useJobFormat } from "./use-job-format";
import { useTranslations } from "@/i18n";

/** BFF DeclineBookingDto reason limit. */
export const DECLINE_REASON_MAX = 1000;

export interface DeclineSheetProps {
  booking: BookingItem | null;
  onClose: () => void;
  /** Resolves true when the decline went through (the sheet then closes). */
  onDecline: (booking: BookingItem, reason: string) => Promise<boolean>;
  busy: boolean;
}

/** Decline a request with an optional reason the customer sees. */
export function DeclineSheet({ booking, onClose, onDecline, busy }: DeclineSheetProps) {
  const t = useTranslations("mobile.jobs.decline");
  const tWeb = useTranslations("dashboard.bookings.confirm");
  const format = useJobFormat();
  const [reason, setReason] = useState("");

  async function submit() {
    if (!booking) return;
    if (await onDecline(booking, reason)) {
      setReason("");
      onClose();
    }
  }

  return (
    <Sheet visible={!!booking} onClose={onClose} title={tWeb("declineTitle")} closeLabel={t("close")}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {booking ? <Text weight="semibold">{jobSummary(booking, format)}</Text> : null}
        <Callout tone="info">{t("message")}</Callout>
        <TextArea
          label={tWeb("declineReasonLabel")}
          placeholder={tWeb("declineReasonPlaceholder")}
          helper={t("reasonHelper")}
          value={reason}
          onChangeText={setReason}
          maxLength={DECLINE_REASON_MAX}
          counter={reason.length > DECLINE_REASON_MAX * 0.8 ? t("counter", { count: reason.length, max: DECLINE_REASON_MAX }) : undefined}
          lines={4}
        />
        <View style={styles.actions}>
          <Button color="danger" onPress={submit} loading={busy}>
            {tWeb("declineConfirm")}
          </Button>
          <Button variant="ghost" color="neutral" onPress={onClose} disabled={busy}>
            {tWeb("declineCancel")}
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
