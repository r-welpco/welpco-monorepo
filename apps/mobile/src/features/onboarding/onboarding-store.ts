/**
 * Whether this device has been through the welcome tour. Read synchronously
 * so the entry point can route on the first render.
 */
import * as SecureStore from "expo-secure-store";

const KEY = "welpco.onboardingSeen";

let seen: boolean | null = null;

export function hasSeenOnboarding(): boolean {
  if (seen === null) {
    try {
      seen = SecureStore.getItem(KEY) === "1";
    } catch {
      seen = false;
    }
  }
  return seen;
}

export function markOnboardingSeen(): void {
  seen = true;
  SecureStore.setItemAsync(KEY, "1").catch(() => undefined);
}

/** Tests only. */
export function resetOnboardingForTests(): void {
  seen = null;
}
