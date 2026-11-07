import { apiClient } from "../client";

/** Mobile app installs that receive pushes (BFF `/api/devices`). */
export interface RegisterPushDeviceParams {
  /** Expo push token, `ExponentPushToken[…]`. */
  token: string;
  platform: "ios" | "android";
  locale?: "en" | "fr";
  appVersion?: string;
}

/** Idempotent; a token registered by another account moves to this one. */
export async function registerPushDevice(params: RegisterPushDeviceParams): Promise<void> {
  await apiClient.post<void>("/api/devices", params);
}

/** Stop pushes to this device. Call while still signed in. */
export async function unregisterPushDevice(token: string): Promise<void> {
  await apiClient.post<void>("/api/devices/unregister", { token });
}
