import { notFound } from "next/navigation";
import { isHumanCheckAction } from "@welpco/api-client";
import { TurnstileEmbed } from "./turnstile-embed";

/**
 * `/embed/turnstile?action=signup_begin|password_reset|resend_verification`
 *
 * Loaded by the mobile app in a WebView (docs/mobile-phase-1-plan.md, D1).
 * Renders the same Turnstile widget as the web forms and hands the token to
 * the app through `window.ReactNativeWebView.postMessage`.
 */
export default async function TurnstileEmbedPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { action } = await searchParams;
  if (!isHumanCheckAction(action)) notFound();
  return <TurnstileEmbed action={action} />;
}
