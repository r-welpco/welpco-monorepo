import { Redirect } from "expo-router";
import { useAuth } from "@/auth/auth-context";
import { routeForSignupState } from "@/auth/signup-flow";
import { encodeTarget, peekPendingLink } from "@/links/targets";

/**
 * Entry point and fallback anchor. Expo Router lands here on launch and
 * whenever the auth guards flip (sign in, sign up, finish, sign out); this
 * sends the user to the right area.
 */
export default function Index() {
  const { status, signupCompleted, signupState, mode } = useAuth();
  if (status !== "signedIn") return <Redirect href="/login" />;
  if (!signupCompleted) return <Redirect href={signupState ? routeForSignupState(signupState) : "/role"} />;
  // A link that arrived before sign-in opens now.
  const pending = peekPendingLink();
  if (pending) return <Redirect href={{ pathname: "/open", params: { target: encodeTarget(pending) } }} />;
  // Customers (and Welpers in customer mode) land on Explore; Welpers on Today.
  return <Redirect href={mode === "customer" ? "/explore" : "/today"} />;
}
