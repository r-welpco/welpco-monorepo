"use client";

import { useTranslations } from "next-intl";
import { ErrorState, Page } from "@/components/next/ui";

export default function HandleError({ reset }: { reset: () => void }) {
  const t = useTranslations("publicWelperProfile");
  const common = useTranslations("dashboard.share");
  return (
    <Page>
      <ErrorState message={t("loadError")} retryLabel={common("retry")} onRetry={reset} />
    </Page>
  );
}
