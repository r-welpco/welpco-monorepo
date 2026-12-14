import { useCallback, useState } from "react";
import * as Haptics from "expo-haptics";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { confirmAction, useToast } from "@welpco/ui-native";
import { useAcceptJob, useDeclineJob } from "@/data/jobs";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import { showPastDate } from "@/features/bookings/schedule";
import { jobSummary, useJobFormat, useRequestAmount } from "./use-job-format";
import { classifyAcceptError } from "./errors";

/** An inline notice the screen shows after an accept that didn't go through. */
export interface RespondNotice {
  kind: "payout" | "customerCard" | "conflict";
  bookingId: string;
}

/**
 * Accept and decline, shared by the Requests tab and job detail: confirm,
 * call the BFF (the row leaves Requests optimistically), haptics and toasts,
 * and the payout / card / conflict notices.
 */
export function useRespondToRequest(options: { onAccepted?: (booking: BookingItem) => void; onDeclined?: () => void } = {}) {
  const t = useTranslations("mobile.jobs.respond");
  const tWeb = useTranslations("dashboard.bookings");
  const format = useJobFormat();
  const requestAmount = useRequestAmount(format);
  const common = useTranslations("mobile.shell.common");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const acceptJob = useAcceptJob();
  const declineJob = useDeclineJob();
  const [notice, setNotice] = useState<RespondNotice | null>(null);
  const { onAccepted, onDeclined } = options;

  const accept = useCallback(
    async (booking: BookingItem) => {
      const amount = requestAmount(booking);
      const context = [
        jobSummary(booking, format),
        showPastDate(booking) ? common("pastDate") : null,
        amount ? [amount.label, amount.value].join(" · ") : null,
      ].filter(Boolean).join("\n");
      const ok = await confirmAction({
        title: tWeb("confirm.acceptTitle"),
        message: [context, t("acceptMessage")].join("\n\n"),
        confirmLabel: tWeb("confirm.acceptConfirm"),
        cancelLabel: tWeb("confirm.acceptCancel"),
      });
      if (!ok) return;
      setNotice(null);
      try {
        await acceptJob.mutateAsync(booking.id);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        toast.show({ message: t("accepted"), tone: "success", icon: "checkmark-circle" });
        onAccepted?.(booking);
      } catch (error) {
        if (handleGuard(error)) return;
        const kind = classifyAcceptError(error);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        if (kind === "payout" || kind === "customerCard" || kind === "conflict") {
          setNotice({ kind, bookingId: booking.id });
        } else if (kind === "gone") {
          toast.show({ message: t("gone"), tone: "info" });
        } else {
          toast.show({ message: errorMessage(error, tWeb("acceptFailed")), tone: "danger" });
        }
      }
    },
    [acceptJob, common, format, requestAmount, errorMessage, handleGuard, onAccepted, t, toast, tWeb],
  );

  /** Declines with an optional reason; resolves true when it went through. */
  const decline = useCallback(
    async (booking: BookingItem, reason: string): Promise<boolean> => {
      setNotice(null);
      try {
        await declineJob.mutateAsync({ bookingId: booking.id, reason });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        toast.show({ message: t("declined"), tone: "success", icon: "checkmark-circle" });
        onDeclined?.();
        return true;
      } catch (error) {
        if (handleGuard(error)) return false;
        if (classifyAcceptError(error) === "gone") {
          toast.show({ message: t("gone"), tone: "info" });
          return true;
        }
        toast.show({ message: errorMessage(error, tWeb("declineFailed")), tone: "danger" });
        return false;
      }
    },
    [declineJob, errorMessage, handleGuard, onDeclined, t, toast, tWeb],
  );

  return {
    accept,
    decline,
    notice,
    dismissNotice: () => setNotice(null),
    /** Id of the request being accepted, for its button's spinner. */
    acceptingId: acceptJob.isPending ? (acceptJob.variables ?? null) : null,
    decliningId: declineJob.isPending ? (declineJob.variables?.bookingId ?? null) : null,
  };
}
