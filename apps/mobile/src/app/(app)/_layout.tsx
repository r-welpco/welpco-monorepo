import { Stack } from "expo-router";
import { useTheme } from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { PaymentsProvider } from "@/payments/stripe";

/**
 * Signed-in app (docs/mobile-phase-2-plan.md, D11).
 *
 * Customers get the native tab bar (Explore, Bookings, Account); task screens
 * (welper profile, booking steps, booking detail, account forms) push above
 * it so the tab bar steps aside during a task. Welper accounts keep the
 * Phase 0 home until Phase 3 builds their side of the app.
 */
export default function AppLayout() {
  const { colors } = useTheme();
  const { account } = useAuth();
  // Offline with no account loaded yet: treat as customer (the common case);
  // the account reloads on the next successful request.
  const isCustomer = (account?.accountType ?? "Customer") === "Customer";

  return (
    <PaymentsProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={isCustomer}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="search" />
          <Stack.Screen name="welper/[id]" />
          <Stack.Screen name="book" options={{ presentation: "modal", gestureEnabled: false }} />
          <Stack.Screen name="bookings/[id]" />
          <Stack.Screen name="account" />
        </Stack.Protected>
        <Stack.Protected guard={!isCustomer}>
          <Stack.Screen name="home" />
        </Stack.Protected>
        <Stack.Screen name="verify-email" />
      </Stack>
    </PaymentsProvider>
  );
}
