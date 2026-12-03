import Constants from "expo-constants";

const BFF_PORT = 3000;
const WEB_PORT = 8081;

/**
 * Local service URL.
 *
 * 1. The env var wins (set per EAS build profile, or in `.env.local`).
 * 2. In development, reuse the host Metro is served from (the dev machine's
 *    LAN IP), so simulators and physical devices on the same network reach
 *    local services without extra setup.
 * 3. Fallback: localhost (iOS simulator only).
 */
function resolveUrl(fromEnv: string | undefined, devPort: number): string {
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  if (__DEV__) {
    const host = Constants.expoConfig?.hostUri?.split(":")[0];
    if (host) return `http://${host}:${devPort}`;
  }
  return `http://localhost:${devPort}`;
}

/** BFF base URL. */
export const API_URL = resolveUrl(process.env.EXPO_PUBLIC_API_URL, BFF_PORT);

/** Web app origin: hosts the Turnstile embed and legal pages. */
export const WEB_URL = resolveUrl(process.env.EXPO_PUBLIC_WEB_URL, WEB_PORT);

export const APP_VARIANT =
  (Constants.expoConfig?.extra?.appVariant as string | undefined) ?? "development";

/** Where "Contact support" links write to. */
export const SUPPORT_EMAIL = "support@welpco.com";
