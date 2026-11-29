import { useCallback, useState } from "react";
import { Stack, useNavigation, usePreventRemove } from "expo-router";
import { confirmAction, useTheme } from "@welpco/ui-native";
import { BookingFlowProvider, useBookingFlow } from "@/features/booking/booking-flow";
import { useTranslations } from "@/i18n";

/**
 * Booking flow (docs/mobile-phase-2-plan.md, D4), presented as a modal from
 * the welper profile: `router.push({ pathname: "/book", params: { welperId, offeringId? } })`.
 *
 *   index   — 1. Service (offering, service type, questions)
 *   when    — 2. Date and times
 *   review  — 3. Price, promo, notes, readiness, confirm
 *   success — request sent (replaces the steps)
 */
export default function BookLayout() {
  const { colors } = useTheme();
  const navigation = useNavigation();
  // Pops the whole modal; the discard guard below asks first when needed.
  const close = useCallback(() => navigation.goBack(), [navigation]);

  return (
    <BookingFlowProvider onClose={close}>
      <DiscardGuard />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="when" />
        <Stack.Screen name="review" />
        <Stack.Screen name="success" options={{ gestureEnabled: false }} />
      </Stack>
    </BookingFlowProvider>
  );
}

/** Close button, Android back and any other dismissal confirm before a started draft is lost. */
function DiscardGuard() {
  const t = useTranslations("mobile.booking.flow");
  const { dirty } = useBookingFlow();
  const [discarded, setDiscarded] = useState(false);
  usePreventRemove(dirty && !discarded, ({ repeat }) => {
    void confirmAction({
      title: t("discardTitle"),
      message: t("discardMessage"),
      confirmLabel: t("discardConfirm"),
      cancelLabel: t("discardCancel"),
      destructive: true,
    }).then((discard) => {
      if (!discard) return;
      setDiscarded(true);
      repeat();
    });
  });
  return null;
}
