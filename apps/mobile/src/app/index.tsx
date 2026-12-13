import { Redirect, usePathname } from "expo-router";
import { useAuth } from "@/auth/auth-context";
import { routeForSignupState } from "@/auth/signup-flow";
import { hasSeenOnboarding } from "@/features/onboarding/onboarding-store";
import { encodeTarget, isGuestLink, peekPendingLink } from "@/links/targets";

/**
 * Entry point and fallback anchor. Expo Router lands here on launch and
 * whenever the auth guards flip (sign in, sign up, finish, sign out); this
 * sends the user to the right area. Signed out: the welcome tour on a first
 * launch, guest browsing after that.
 */
export default function Index() {
  const { status, signupCompleted, signupState, mode } = useAuth();
  // Re-render when the route settles. The first redirect after a guard flip can
  // run before the navigator has the new screens and is dropped; without this
  // nothing retries it and the screen stays blank after sign-in or sign-out.
  usePathname();
  if (status !== "signedIn") {
    // A shared welper link opens for guests too; other links wait for sign-in.
    const link = peekPendingLink();
    if (link && isGuestLink(link)) {
      return <Redirect href={{ pathname: "/open", params: { target: encodeTarget(link) } }} />;
    }
    return <Redirect href={hasSeenOnboarding() ? "/guest" : "/welcome"} />;
  }
  if (!signupCompleted) return <Redirect href={signupState ? routeForSignupState(signupState) : "/role"} />;
  // A link that arrived before sign-in opens now.
  const pending = peekPendingLink();
  if (pending) return <Redirect href={{ pathname: "/open", params: { target: encodeTarget(pending) } }} />;
  // Customers (and Welpers in customer mode) land on Explore; Welpers on Today.
  return <Redirect href={mode === "customer" ? "/explore" : "/today"} />;
}
