import { useCallback, useState } from "react";
import * as Haptics from "expo-haptics";
import { useToast } from "@welpco/ui-native";
import { PaymentError, useApproveExtraCharge, useApproveHold } from "@/payments/use-payments";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";

/**
 * Approve the card hold or an extra charge from booking detail. Only runs on
 * a tap: the hold route is limited to 5 calls per hour per booking.
 */
export function useApprovePayment(bookingId: string) {
  const t = useTranslations("mobile.bookings.detail");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const approveHold = useApproveHold(bookingId);
  const approveExtra = useApproveExtraCharge(bookingId);
  const [busy, setBusy] = useState(false);

  const fail = useCallback(
    (error: unknown) => {
      if (handleGuard(error)) return;
      const message =
        error instanceof PaymentError
          ? error.kind === "notConfigured"
            ? t("stripeNotConfigured")
            : error.kind === "stripe" && error.message
              ? error.message
              : t("approveFailed")
          : errorMessage(error, t("approveFailed"));
      toast.show({ message, tone: "danger" });
    },
    [errorMessage, handleGuard, t, toast],
  );

  const hold = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const outcome = await approveHold();
      if (outcome === "approved") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        toast.show({ message: t("holdApproved"), tone: "success", icon: "checkmark-circle" });
      } else if (outcome === "alreadyApproved") {
        toast.show({ message: t("holdAlreadyApproved"), tone: "info" });
      }
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }, [approveHold, busy, fail, t, toast]);

  const extra = useCallback(
    async (clientSecret: string) => {
      if (busy) return;
      setBusy(true);
      try {
        const outcome = await approveExtra(clientSecret);
        if (outcome === "approved") {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          toast.show({ message: t("extraApproved"), tone: "success", icon: "checkmark-circle" });
        }
      } catch (error) {
        fail(error);
      } finally {
        setBusy(false);
      }
    },
    [approveExtra, busy, fail, t, toast],
  );

  return { busy, hold, extra };
}
