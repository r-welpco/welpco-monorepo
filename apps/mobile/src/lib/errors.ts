import { useCallback } from "react";
import { Alert } from "react-native";
import { useRouter } from "expo-router";
import {
  API_ERROR_CODES,
  apiErrorCode,
  EmailVerificationRequiredError,
  isNetworkError,
  isRateLimited,
  marketplacePolicyViolations,
  type MarketplaceViolation,
} from "@welpco/api-client";
import { useLocale, useTranslations } from "@/i18n";
import { joinList } from "./format";

/**
 * Message for a failed request: offline and rate-limit errors get their own
 * copy; anything else uses the screen's `fallback`.
 */
export function useErrorMessage() {
  const t = useTranslations("mobile.errors");
  return useCallback(
    (error: unknown, fallback: string): string => {
      if (isNetworkError(error)) return t("offline");
      if (isRateLimited(error)) return t("tooManyAttempts");
      return fallback;
    },
    [t],
  );
}

/**
 * Bio-specific copy for MARKETPLACE_DESCRIPTION_POLICY_VIOLATION (same
 * template as web: `validation.publicContentPolicy.contexts.bio`). Null for
 * other errors.
 */
export function useBioPolicyMessage() {
  const t = useTranslations("validation.publicContentPolicy");
  const locale = useLocale();
  return useCallback(
    (error: unknown): string | null => {
      const violations = marketplacePolicyViolations(error);
      if (violations === null) return null;
      const label: Record<MarketplaceViolation, string> = {
        email: t("violations.email"),
        phone: t("violations.phone"),
        negotiation: t("violations.negotiation"),
      };
      const list = violations.length
        ? joinList(violations.map((v) => label[v]), locale)
        : t("violations.restrictedContent");
      return t("contexts.bio", { violations: list });
    },
    [locale, t],
  );
}

/**
 * Handles the account-state errors any product action can hit, so screens
 * don't each reimplement them. Returns true when the error was handled.
 *
 * - 403 EMAIL_VERIFICATION_REQUIRED: offer the code screen (Phase 1, D3).
 * - 403 SIGNUP_COMPLETION_REQUIRED: the query cache already refreshes the
 *   session (src/lib/query-client.ts), which re-routes to the wizard.
 */
export function useAccountGuardHandler() {
  const t = useTranslations("mobile.shell");
  const router = useRouter();
  return useCallback(
    (error: unknown): boolean => {
      const code = apiErrorCode(error);
      if (error instanceof EmailVerificationRequiredError || code === API_ERROR_CODES.emailVerificationRequired) {
        Alert.alert(t("verifyGate.title"), t("verifyGate.message"), [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("verifyGate.action"), onPress: () => router.push("/verify-email") },
        ]);
        return true;
      }
      return code === API_ERROR_CODES.signupCompletionRequired;
    },
    [router, t],
  );
}
