import Constants from "expo-constants";

const BFF_PORT = 3000;

/**
 * BFF base URL.
 *
 * 1. `EXPO_PUBLIC_API_URL` wins (set per EAS build profile, or in `.env.local`).
 * 2. In development, reuse the host Metro is served from (the dev machine's
 *    LAN IP), so simulators and physical devices on the same network reach the
 *    local BFF without extra setup.
 * 3. Fallback: localhost (iOS simulator only).
 */
function resolveApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, "");

  if (__DEV__) {
    const host = Constants.expoConfig?.hostUri?.split(":")[0];
    if (host) return `http://${host}:${BFF_PORT}`;
  }
  return `http://localhost:${BFF_PORT}`;
}

export const API_URL = resolveApiUrl();

export const APP_VARIANT =
  (Constants.expoConfig?.extra?.appVariant as string | undefined) ?? "development";
