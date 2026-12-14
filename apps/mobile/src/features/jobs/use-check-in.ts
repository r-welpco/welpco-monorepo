import { useCallback } from "react";
import * as Haptics from "expo-haptics";
import { confirmAction, useToast } from "@welpco/ui-native";
import { useCheckInJob } from "@/data/jobs";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import { classifyCheckInError } from "./errors";

/**
 * Check in to a job, shared by Today and job detail: confirm, call the BFF,
 * haptics and toasts. `onTooEarly` runs when the BFF says the window isn't
 * open yet, so the screen can reload the job.
 */
export function useCheckIn(bookingId: string, options: { summary?: string; onCheckedIn?: () => void; onTooEarly?: () => void } = {}) {
  const t = useTranslations("mobile.jobs.detail");
  const tWeb = useTranslations("dashboard.bookingsDetail");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const mutation = useCheckInJob(bookingId);
  const { mutateAsync } = mutation;
  const { summary, onCheckedIn, onTooEarly } = options;

  const checkIn = useCallback(async () => {
    const ok = await confirmAction({
      title: tWeb("confirmCheckInTitle"),
      message: [summary, tWeb("confirmCheckInDescription")].filter(Boolean).join("\n\n"),
      confirmLabel: tWeb("confirmCheckInConfirm"),
      cancelLabel: tWeb("confirmCheckInCancel"),
    });
    if (!ok) return;
    try {
      await mutateAsync();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast.show({ message: t("checkedIn"), tone: "success", icon: "checkmark-circle" });
      onCheckedIn?.();
    } catch (error) {
      if (handleGuard(error)) return;
      const kind = classifyCheckInError(error);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      if (kind === "tooEarly") {
        toast.show({ message: tWeb("checkInTooEarly"), tone: "warning" });
        onTooEarly?.();
      } else if (kind === "noSchedule") {
        toast.show({ message: t("checkInNoSchedule"), tone: "danger" });
      } else {
        toast.show({ message: errorMessage(error, tWeb("checkInFailed")), tone: "danger" });
      }
    }
  }, [errorMessage, handleGuard, mutateAsync, onCheckedIn, onTooEarly, summary, t, tWeb, toast]);

  return { checkIn, checkingIn: mutation.isPending };
}
