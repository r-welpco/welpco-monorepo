import { Stack } from "expo-router";
import { useReducedMotion, useTheme } from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { PaymentsProvider } from "@/payments/stripe";
import { PushProvider } from "@/push/push-provider";

/**
 * Signed-in app (docs/mobile-phase-2-plan.md D11, docs/mobile-phase-3-plan.md W-D1).
 *
 * The acting mode picks the tab bar: customers (and Welper accounts in
 * customer mode) get Explore / Bookings / Account; Welpers get Today /
 * Requests / Jobs / Account. Task screens push above the tabs so the tab bar
 * steps aside during a task.
 */
export default function AppLayout() {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const { mode } = useAuth();
  const customerMode = mode === "customer";

  return (
    <PaymentsProvider>
      <PushProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: reduced ? "none" : "default",
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={customerMode}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="search" />
          <Stack.Screen name="welper/[id]" />
          <Stack.Screen name="book" options={{ presentation: "modal", gestureEnabled: false }} />
          <Stack.Screen name="bookings/[id]" />
        </Stack.Protected>
        <Stack.Protected guard={!customerMode}>
          <Stack.Screen name="(welper)" />
          <Stack.Screen name="jobs/[id]" />
        </Stack.Protected>
        <Stack.Screen name="account" />
        <Stack.Screen name="verify-email" />
        <Stack.Screen name="notifications" />
        {/* The conversation for a booking, in either mode. */}
        <Stack.Screen name="chat/[bookingId]" />
      </Stack>
      </PushProvider>
    </PaymentsProvider>
  );
}
