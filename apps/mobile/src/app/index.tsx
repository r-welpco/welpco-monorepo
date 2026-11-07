import { Redirect } from "expo-router";
import { useAuth } from "@/auth/auth-context";
import { routeForSignupState } from "@/auth/signup-flow";

/**
 * Entry point and fallback anchor. Expo Router lands here on launch and
 * whenever the auth guards flip (sign in, sign up, finish, sign out); this
 * sends the user to the right area.
 */
export default function Index() {
  const { status, signupCompleted, signupState, mode } = useAuth();
  if (status !== "signedIn") return <Redirect href="/login" />;
  if (!signupCompleted) return <Redirect href={signupState ? routeForSignupState(signupState) : "/role"} />;
  // Customers (and Welpers in customer mode) land on Explore; Welpers on Today.
  return <Redirect href={mode === "customer" ? "/explore" : "/today"} />;
}
