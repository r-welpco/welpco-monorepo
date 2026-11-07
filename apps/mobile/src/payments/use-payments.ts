import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  confirmPayment,
  handleNextAction,
  initPaymentSheet,
  presentPaymentSheet,
} from "@stripe/stripe-react-native";
import {
  completeSetupIntent,
  createBookingPaymentIntent,
  createSetupIntent,
  detachPaymentMethod,
  listPaymentMethods,
  setDefaultPaymentMethod,
} from "@welpco/api-client/services/payment-service";
import { useTheme } from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { isStripeConfigured, stripeReturnUrl } from "./stripe";

export const paymentKeys = {
  methods: ["paymentMethods"] as const,
};

/** Saved cards. Only meaningful for customers. */
export function usePaymentMethods() {
  const { account } = useAuth();
  return useQuery({
    queryKey: paymentKeys.methods,
    queryFn: listPaymentMethods,
    enabled: account?.accountType === "Customer",
  });
}

export class PaymentError extends Error {
  constructor(
    message: string,
    readonly kind: "notConfigured" | "stripe" | "server",
  ) {
    super(message);
  }
}

/** "seti_123_secret_abc" -> "seti_123" */
export function intentIdFromClientSecret(clientSecret: string): string {
  return clientSecret.split("_secret_")[0] ?? clientSecret;
}

function invalidateAccountPaymentState(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: paymentKeys.methods }),
    queryClient.invalidateQueries({ queryKey: ["customerProfile"] }),
    queryClient.invalidateQueries({ queryKey: ["setupChecklist"] }),
  ]);
}

/**
 * Save a card with Stripe's PaymentSheet in setup mode
 * (docs/mobile-phase-2-plan.md, D1): the BFF creates the SetupIntent, the
 * sheet collects and confirms the card (bank authentication included), then
 * the BFF makes it the default. Resolves "canceled" when the user closes the sheet.
 */
export function useSaveCard() {
  const queryClient = useQueryClient();
  const { colors, scheme } = useTheme();

  return useCallback(async (): Promise<"saved" | "canceled"> => {
    if (!isStripeConfigured) throw new PaymentError("Stripe is not configured", "notConfigured");
    const { clientSecret } = await createSetupIntent();
    if (!clientSecret) throw new PaymentError("No client secret", "server");

    const init = await initPaymentSheet({
      merchantDisplayName: "Welpco",
      setupIntentClientSecret: clientSecret,
      returnURL: stripeReturnUrl(),
      style: scheme === "dark" ? "alwaysDark" : "alwaysLight",
      appearance: {
        colors: { primary: colors.roles.primary[9] },
        shapes: { borderRadius: 12 },
      },
    });
    if (init.error) throw new PaymentError(init.error.message, "stripe");

    const result = await presentPaymentSheet();
    if (result.error) {
      if (result.error.code === "Canceled") return "canceled";
      throw new PaymentError(result.error.message, "stripe");
    }

    // The webhook does the same; completing here makes the card usable at once.
    await completeSetupIntent(intentIdFromClientSecret(clientSecret));
    await invalidateAccountPaymentState(queryClient);
    return "saved";
  }, [colors, queryClient, scheme]);
}

export function useSetDefaultCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (paymentMethodId: string) => setDefaultPaymentMethod(paymentMethodId),
    onSuccess: () => invalidateAccountPaymentState(queryClient),
  });
}

export function useRemoveCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (paymentMethodId: string) => detachPaymentMethod(paymentMethodId),
    onSuccess: () => invalidateAccountPaymentState(queryClient),
  });
}

async function authenticate(clientSecret: string, status: string | undefined) {
  // `requires_confirmation`: the card is attached but the intent was never
  // confirmed (the bank asked for authentication off-session). Confirming
  // without params uses that card and runs authentication if needed.
  const result =
    status === "requires_confirmation"
      ? await confirmPayment(clientSecret)
      : await handleNextAction(clientSecret, stripeReturnUrl());
  if (result.error) {
    if (result.error.code === "Canceled") return "canceled" as const;
    throw new PaymentError(result.error.message, "stripe");
  }
  return "approved" as const;
}

/**
 * Approve the booking hold when the bank requires authentication.
 * `POST /bookings/:id/payment-intent` is limited to 5 calls per hour per
 * booking: one call to get the intent, one after authenticating so the BFF
 * records the hold (webhooks may not reach a local BFF).
 */
export function useApproveHold(bookingId: string) {
  const queryClient = useQueryClient();
  return useCallback(async (): Promise<"approved" | "canceled" | "alreadyApproved"> => {
    if (!isStripeConfigured) throw new PaymentError("Stripe is not configured", "notConfigured");
    const intent = await createBookingPaymentIntent(bookingId);
    let outcome: "approved" | "canceled" | "alreadyApproved" = "alreadyApproved";
    if (intent.requiresAction && intent.clientSecret) {
      outcome = await authenticate(intent.clientSecret, intent.status);
      if (outcome === "approved") await createBookingPaymentIntent(bookingId).catch(() => undefined);
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["booking", bookingId] }),
      queryClient.invalidateQueries({ queryKey: ["bookings"] }),
    ]);
    return outcome;
  }, [bookingId, queryClient]);
}

/** Approve an extra charge after the receipt (`paymentPhase === "requires_action"`). */
export function useApproveExtraCharge(bookingId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (clientSecret: string): Promise<"approved" | "canceled"> => {
      if (!isStripeConfigured) throw new PaymentError("Stripe is not configured", "notConfigured");
      const outcome = await authenticate(clientSecret, "requires_action");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["booking", bookingId] }),
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
      ]);
      return outcome;
    },
    [bookingId, queryClient],
  );
}
