import * as SecureStore from "expo-secure-store";
import type { AuthTokens } from "@welpco/api-client/services/auth-session-service";

/**
 * BFF access + refresh tokens in the OS keychain / keystore, with an in-memory
 * copy so requests don't hit SecureStore every time.
 *
 * `WHEN_UNLOCKED_THIS_DEVICE_ONLY`: readable only while the device is unlocked
 * and never migrated to a new device through backups.
 */
const ACCESS_KEY = "welpco.accessToken";
const REFRESH_KEY = "welpco.refreshToken";

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let cache: AuthTokens | null = null;
let loaded = false;

export async function loadTokens(): Promise<AuthTokens | null> {
  if (loaded) return cache;
  const [accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_KEY, OPTIONS),
    SecureStore.getItemAsync(REFRESH_KEY, OPTIONS),
  ]);
  cache = accessToken && refreshToken ? { accessToken, refreshToken } : null;
  loaded = true;
  return cache;
}

export async function saveTokens(tokens: AuthTokens): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_KEY, tokens.accessToken, OPTIONS),
    SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken, OPTIONS),
  ]);
  cache = tokens;
  loaded = true;
}

export async function clearTokens(): Promise<void> {
  cache = null;
  loaded = true;
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_KEY, OPTIONS),
    SecureStore.deleteItemAsync(REFRESH_KEY, OPTIONS),
  ]);
}
