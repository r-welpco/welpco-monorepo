import { createContext, use, useCallback, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { isOwnPage } from "./own-page";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import {
  parseTurnstileEmbedMessage,
  TURNSTILE_EMBED_PATH,
  type HumanCheckAction,
} from "@welpco/api-client";
import { Button, Callout, PAGE_GUTTER, Sheet, SPACE, Text, useTheme } from "@welpco/ui-native";
import { useLocale, useTranslations } from "@/i18n";
import { WEB_URL } from "@/lib/config";

/**
 * Result of a human check: a Turnstile token, `{}` when verification isn't
 * configured (local dev — the BFF accepts no token outside production), or
 * `null` when the user closed the sheet.
 */
export type HumanCheckResult = { turnstileToken?: string } | null;

type RequestHumanCheck = (action: HumanCheckAction) => Promise<HumanCheckResult>;

const HumanCheckContext = createContext<RequestHumanCheck | null>(null);

/**
 * Hosts the Turnstile sheet (docs/mobile-phase-1-plan.md, D1). Screens call
 * `useHumanCheck()(action)` right before a protected request.
 */
export function HumanCheckProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("mobile.humanCheck");
  const locale = useLocale();
  const { colors } = useTheme();
  const [action, setAction] = useState<HumanCheckAction | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const resolver = useRef<((result: HumanCheckResult) => void) | null>(null);

  const settle = useCallback((result: HumanCheckResult) => {
    resolver.current?.(result);
    resolver.current = null;
    setAction(null);
    setFailed(false);
  }, []);

  const request = useCallback<RequestHumanCheck>(
    (next) => {
      // A second request replaces a pending one (only one sheet at a time).
      resolver.current?.(null);
      return new Promise((resolve) => {
        resolver.current = resolve;
        setFailed(false);
        setAttempt((n) => n + 1);
        setAction(next);
      });
    },
    [],
  );

  function onMessage(event: WebViewMessageEvent) {
    // Only trust messages from our own embed page.
    if (!event.nativeEvent.url.startsWith(WEB_URL)) return;
    const message = parseTurnstileEmbedMessage(event.nativeEvent.data);
    if (!message || message.action !== action) return;
    if (message.type === "token") settle({ turnstileToken: message.token });
    else if (message.type === "unavailable") settle({});
    else if (message.type === "error") setFailed(true);
  }

  const uri = action
    ? `${WEB_URL}${TURNSTILE_EMBED_PATH}?action=${encodeURIComponent(action)}&lang=${locale}`
    : null;

  return (
    <HumanCheckContext value={request}>
      {children}
      <Sheet visible={action !== null} onClose={() => settle(null)} title={t("title")} closeLabel={t("cancel")}>
        <View style={styles.body}>
          <Text color="muted" align="center">
            {t("checking")}
          </Text>
          {failed ? (
            <View style={styles.failed}>
              <Callout tone="danger">{t("failed")}</Callout>
              <Button
                variant="soft"
                onPress={() => {
                  setFailed(false);
                  setAttempt((n) => n + 1);
                }}
              >
                {t("retry")}
              </Button>
            </View>
          ) : null}
          {uri ? (
            <WebView
              key={attempt}
              source={{ uri }}
              onMessage={onMessage}
              onError={() => setFailed(true)}
              onHttpError={() => setFailed(true)}
              // The Turnstile widget runs in an iframe from challenges.cloudflare.com,
              // so subframes may load anything; the page itself must stay on our
              // web app (a non-whitelisted origin would be handed to Safari).
              originWhitelist={["*"]}
              onShouldStartLoadWithRequest={(request) =>
                request.isTopFrame === false || isOwnPage(request.url, WEB_URL)
              }
              style={[styles.webview, { backgroundColor: colors.background }]}
              containerStyle={{ backgroundColor: colors.background }}
              startInLoadingState
              renderLoading={() => (
                <View style={styles.loading}>
                  <ActivityIndicator color={colors.roles.primary[9]} />
                </View>
              )}
              // The embed page needs JS but nothing persistent.
              incognito
              setSupportMultipleWindows={false}
            />
          ) : null}
        </View>
      </Sheet>
    </HumanCheckContext>
  );
}

export function useHumanCheck(): RequestHumanCheck {
  const request = use(HumanCheckContext);
  if (!request) throw new Error("useHumanCheck must be used inside <HumanCheckProvider>");
  return request;
}

const styles = StyleSheet.create({
  body: { flex: 1, padding: PAGE_GUTTER, gap: SPACE["4"] },
  failed: { gap: SPACE["3"] },
  webview: { flex: 1 },
  loading: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
});
