"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { HumanCheckAction, TurnstileEmbedMessage } from "@welpco/api-client";
import { TurnstileWidget } from "@/components/security/turnstile-widget";
import styles from "./turnstile-embed.module.css";

declare global {
  interface Window {
    /** Injected by react-native-webview. */
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

type EmbedState = "pending" | "verified" | "expired" | "error" | "unavailable";

function postToApp(message: TurnstileEmbedMessage) {
  window.ReactNativeWebView?.postMessage(JSON.stringify(message));
}

export function TurnstileEmbed({ action }: { action: HumanCheckAction }) {
  const siteKeyConfigured = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  const [state, setState] = useState<EmbedState>(siteKeyConfigured ? "pending" : "unavailable");

  // No site key (local dev): tell the app to continue without a token.
  useEffect(() => {
    if (!siteKeyConfigured) {
      postToApp({ source: "welpco-turnstile", type: "unavailable", action });
    }
  }, [action, siteKeyConfigured]);

  // The widget also reports `null` when it first mounts; only a null after a
  // token was issued is a real expiry.
  const tokenIssued = useRef(false);

  // Stable callbacks: TurnstileWidget re-renders the widget when they change.
  const handleToken = useCallback(
    (token: string | null) => {
      if (token) {
        tokenIssued.current = true;
        setState("verified");
        postToApp({ source: "welpco-turnstile", type: "token", action, token });
      } else if (tokenIssued.current) {
        tokenIssued.current = false;
        setState("expired");
        postToApp({ source: "welpco-turnstile", type: "expired", action });
      }
    },
    [action],
  );

  const handleError = useCallback(() => {
    setState("error");
    postToApp({ source: "welpco-turnstile", type: "error", action });
  }, [action]);

  return (
    <main data-turnstile-state={state} className={styles.frame}>
      <TurnstileWidget action={action} onToken={handleToken} onError={handleError} />
    </main>
  );
}
