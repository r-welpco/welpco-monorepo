/**
 * Push notifications (docs/mobile-phase-4-plan.md, P-D1, P-D8b): permission,
 * Expo push token and registration with the BFF.
 *
 * Push needs an EAS project id and, on iOS, a real device or a development
 * build. In Expo Go or without the id, registration quietly does nothing;
 * everything else (settings, prompts, tap handling) still works.
 */
import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { registerPushDevice, unregisterPushDevice } from "@welpco/api-client/services/device-service";

const TOKEN_KEY = "welpco.pushToken";
export const ANDROID_CHANNEL_ID = "default";

export type PushPermission = "granted" | "denied" | "undetermined";

type PermissionResponse = Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>;

/** "denied" only when the system won't ask again; the user must go to Settings. */
export function toPushPermission(response: Pick<PermissionResponse, "status" | "canAskAgain" | "ios">): PushPermission {
  const iosStatus = response.ios?.status;
  if (
    response.status === "granted" ||
    iosStatus === Notifications.IosAuthorizationStatus.PROVISIONAL ||
    iosStatus === Notifications.IosAuthorizationStatus.EPHEMERAL
  ) {
    return "granted";
  }
  if (response.status === "denied" && !response.canAskAgain) return "denied";
  return "undetermined";
}

export async function getPushPermission(): Promise<PushPermission> {
  try {
    return toPushPermission(await Notifications.getPermissionsAsync());
  } catch {
    return "undetermined";
  }
}

export async function requestPushPermission(): Promise<PushPermission> {
  try {
    await ensureAndroidChannel();
    return toPushPermission(
      await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      }),
    );
  } catch {
    return getPushPermission();
  }
}

function easProjectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

/** Android 8+ shows nothing without a channel. */
async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: "Welpco",
    importance: Notifications.AndroidImportance.HIGH,
  }).catch(() => undefined);
}

export type RegisterResult = "registered" | "noPermission" | "unavailable";

/**
 * Registers this install for the signed-in account. Safe to call often:
 * the token can change, and the BFF upserts it (moving it from any other
 * account that used this phone).
 */
export async function registerDeviceForPush(locale: "en" | "fr"): Promise<RegisterResult> {
  if ((await getPushPermission()) !== "granted") return "noPermission";
  const projectId = easProjectId();
  if (!projectId) return "unavailable";
  try {
    await ensureAndroidChannel();
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await registerPushDevice({
      token,
      platform: Platform.OS === "ios" ? "ios" : "android",
      locale,
      ...(Constants.expoConfig?.version ? { appVersion: Constants.expoConfig.version } : {}),
    });
    await SecureStore.setItemAsync(TOKEN_KEY, token).catch(() => undefined);
    return "registered";
  } catch (error) {
    if (__DEV__) console.warn("[push] registration skipped:", (error as Error).message);
    return "unavailable";
  }
}

/** Stops pushes to this phone. Call while the session is still valid (before signing out). */
export async function unregisterDeviceForPush(): Promise<void> {
  const token = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
  if (!token) return;
  await unregisterPushDevice(token).catch(() => undefined);
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined);
}
