import { useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";

/**
 * Which side of the app a Welper account is using (docs/mobile-phase-3-plan.md,
 * W-D2). Customer accounts are always "customer"; a Welper account can act as a
 * customer, which the BFF honours via the `X-Welpco-Role: customer` header
 * (downgrade only). Persisted per device so the choice survives restarts.
 */
export type ActingMode = "welper" | "customer";

const KEY = "welpco.actingMode";
let mode: ActingMode = "welper";
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export async function loadActingMode(): Promise<ActingMode> {
  if (loaded) return mode;
  const stored = await SecureStore.getItemAsync(KEY).catch(() => null);
  mode = stored === "customer" ? "customer" : "welper";
  loaded = true;
  emit();
  return mode;
}

export function getActingMode(): ActingMode {
  return mode;
}

export async function setActingMode(next: ActingMode): Promise<void> {
  mode = next;
  loaded = true;
  emit();
  if (next === "customer") await SecureStore.setItemAsync(KEY, next).catch(() => undefined);
  else await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
}

/** Forget the choice (sign-out), so the next account starts in its own role. */
export async function resetActingMode(): Promise<void> {
  await setActingMode("welper");
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The stored mode for a Welper account (meaningless for customer accounts). */
export function useActingMode(): ActingMode {
  return useSyncExternalStore(subscribe, getActingMode, getActingMode);
}
