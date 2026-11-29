import type { ReactNode } from "react";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Linking from "expo-linking";
import { StripeProvider } from "@stripe/stripe-react-native";

/** Stripe publishable key (test key in development). Public by design. */
export const STRIPE_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";

export const isStripeConfigured = STRIPE_PUBLISHABLE_KEY.startsWith("pk_");

/**
 * Where the bank's authentication page returns to. Expo Go needs the
 * `exp://…/--/` form; builds use the app's own scheme (welpco-dev://…).
 */
export function stripeReturnUrl(): string {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient
    ? Linking.createURL("/--/stripe-redirect")
    : Linking.createURL("stripe-redirect");
}

function urlScheme(): string | undefined {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return Linking.createURL("/--/");
  }
  const scheme = Constants.expoConfig?.scheme;
  return Array.isArray(scheme) ? scheme[0] : scheme;
}

/** Wraps the signed-in app; card screens degrade gracefully when no key is configured. */
export function PaymentsProvider({ children }: { children: ReactNode }) {
  if (!isStripeConfigured) return <>{children}</>;
  return (
    <StripeProvider publishableKey={STRIPE_PUBLISHABLE_KEY} urlScheme={urlScheme()}>
      <>{children}</>
    </StripeProvider>
  );
}
