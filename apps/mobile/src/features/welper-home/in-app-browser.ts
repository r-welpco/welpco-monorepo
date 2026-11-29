import { useCallback } from "react";
import { AppState, Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { useTheme } from "@welpco/ui-native";
import { useLocale } from "@/i18n";
import { WEB_URL } from "@/lib/config";
import { webUrl } from "./checklist";

/** Resolves the next time the app comes back to the foreground. */
function nextReturnToApp(): Promise<void> {
  return new Promise((resolve) => {
    let left = AppState.currentState !== "active";
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        left = true;
        return;
      }
      if (left) {
        subscription.remove();
        resolve();
      }
    });
  });
}

/**
 * Opens `url` in the in-app browser (SFSafariViewController / Custom Tabs)
 * and resolves once the person is back in the app, so callers can refresh
 * (W-D5, W-D6). iOS resolves on close; Android resolves as soon as the tab
 * opens, so there we wait for the app to return to the foreground.
 */
export async function openInAppBrowser(
  url: string,
  options: { tint?: string } = {},
): Promise<void> {
  const result = await WebBrowser.openBrowserAsync(url, {
    controlsColor: options.tint,
    dismissButtonStyle: "done",
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    createTask: false,
  });
  if (Platform.OS === "android" && result.type === WebBrowser.WebBrowserResultType.OPENED) {
    await nextReturnToApp();
  }
}

/** Opens a web dashboard path (e.g. `/dashboard/profile?tab=offerings`) in the in-app browser. */
export function useOpenWebPath() {
  const locale = useLocale();
  const { colors } = useTheme();
  const tint = colors.roles.primary[11];
  return useCallback(
    (path: string) => openInAppBrowser(webUrl(WEB_URL, path, locale), { tint }),
    [locale, tint],
  );
}
