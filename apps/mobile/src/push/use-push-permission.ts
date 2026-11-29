import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { useLocale } from "@/i18n";
import { getPushPermission, registerDeviceForPush, requestPushPermission, type PushPermission } from "./push";

/**
 * System notification permission, re-read whenever the app comes back to the
 * foreground (the user may have changed it in Settings). `request()` asks,
 * and registers the device when granted.
 */
export function usePushPermission() {
  const locale = useLocale();
  const [permission, setPermission] = useState<PushPermission | null>(null);

  useEffect(() => {
    let alive = true;
    const read = () => void getPushPermission().then((value) => alive && setPermission(value));
    read();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") read();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  const request = useCallback(async () => {
    const next = await requestPushPermission();
    setPermission(next);
    if (next === "granted") await registerDeviceForPush(locale);
    return next;
  }, [locale]);

  return { permission, request };
}
