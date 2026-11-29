import { useSyncExternalStore } from "react";
import { CANADIAN_POSTAL_CODE_REGEX } from "@welpco/validation";

/** Country used to disambiguate postal codes for the BFF geocoder (same default as web). */
export const SEARCH_COUNTRY_CODE = "CA";

/**
 * Where to search around. Either a typed postal code (geocoded by the BFF)
 * or the device position; `postalCode` on a device location is only a label
 * from reverse geocoding and is not sent with the search.
 */
export type SearchLocation =
  | { source: "postal"; postalCode: string; fromHome?: boolean }
  | { source: "device"; latitude: number; longitude: number; postalCode: string | null };

/**
 * Tiny in-memory store shared by Explore and Search, so a location chosen on
 * one screen is used by the other. Lives for the app session only; it isn't
 * persisted (a stale GPS fix is worse than asking again).
 */
let current: SearchLocation | null = null;
let touched = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function getSearchLocation(): SearchLocation | null {
  return current;
}

export function setSearchLocation(location: SearchLocation | null): void {
  touched = true;
  if (current === location) return;
  current = location;
  emit();
}

/**
 * Sets a default (e.g. the customer's home postal code) only if nothing was
 * ever chosen this session, so clearing or changing it is never undone.
 */
export function seedSearchLocation(location: SearchLocation): void {
  if (touched) return;
  setSearchLocation(location);
}

/** Adds the reverse-geocoded postal code to the device location, if it is still the current one. */
export function labelDeviceLocation(latitude: number, longitude: number, postalCode: string | null): void {
  if (current?.source !== "device" || current.latitude !== latitude || current.longitude !== longitude) return;
  current = { ...current, postalCode };
  emit();
}

export function subscribeSearchLocation(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * On sign-out: a location that came from the account's home address must not
 * stay behind for whoever uses the phone next. One the person picked stays.
 */
export function forgetHomeSearchLocation(): void {
  if (current?.source === "postal" && current.fromHome) resetSearchLocationStore();
}

/** Forget everything, including whether a location was ever set. */
export function resetSearchLocationStore(): void {
  current = null;
  touched = false;
  emit();
}

export function useSearchLocation(): SearchLocation | null {
  return useSyncExternalStore(subscribeSearchLocation, getSearchLocation, getSearchLocation);
}

/**
 * "h2x1y4", "H2X-1Y4", " h2x 1y4 " → "H2X 1Y4". Null when it isn't a
 * Canadian postal code.
 */
export function normalizePostalCode(input: string | null | undefined): string | null {
  const compact = (input ?? "").trim().toUpperCase().replace(/[\s-]+/g, "");
  if (!CANADIAN_POSTAL_CODE_REGEX.test(compact)) return null;
  return `${compact.slice(0, 3)} ${compact.slice(3)}`;
}

/** Short label for the chosen location (postal code), or null for an unlabelled device fix. */
export function searchLocationLabel(location: SearchLocation | null): string | null {
  if (!location) return null;
  return location.postalCode ?? null;
}
