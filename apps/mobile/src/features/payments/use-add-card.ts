import { useCallback, useRef, useState } from "react";
import * as Haptics from "expo-haptics";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import { PaymentError, useSaveCard } from "@/payments/use-payments";

export type AddCardResult =
  | { status: "saved" }
  | { status: "canceled" }
  /** Handled already (verify-email prompt). */
  | { status: "guarded" }
  | { status: "failed"; message: string };

/**
 * "Add card" with Stripe's sheet, shared by the payment methods screen and
 * the booking readiness row. Closing the sheet is not an error; failures
 * come back as a ready-to-show message so each screen picks toast or inline.
 */
export function useAddCard() {
  const t = useTranslations("mobile.payments");
  const saveCard = useSaveCard();
  const handleGuard = useAccountGuardHandler();
  const errorMessage = useErrorMessage();
  const [adding, setAdding] = useState(false);
  const inFlight = useRef(false);

  const addCard = useCallback(async (): Promise<AddCardResult> => {
    if (inFlight.current) return { status: "canceled" };
    inFlight.current = true;
    setAdding(true);
    try {
      const outcome = await saveCard();
      if (outcome === "canceled") return { status: "canceled" };
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return { status: "saved" };
    } catch (error) {
      if (handleGuard(error)) return { status: "guarded" };
      if (error instanceof PaymentError) {
        if (error.kind === "notConfigured") return { status: "failed", message: t("notConfigured.message") };
        // Stripe's own messages are localized by the SDK and say what went wrong with the card.
        if (error.kind === "stripe" && error.message) return { status: "failed", message: error.message };
      }
      return { status: "failed", message: errorMessage(error, t("addFailed")) };
    } finally {
      inFlight.current = false;
      setAdding(false);
    }
  }, [errorMessage, handleGuard, saveCard, t]);

  return { addCard, adding };
}
