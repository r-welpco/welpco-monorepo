import { useCallback } from "react";
import {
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
