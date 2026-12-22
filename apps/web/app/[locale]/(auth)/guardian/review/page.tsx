import { Suspense } from "react";
import { AuthSearchParamsFallback } from "@/components/layout/auth-search-params-fallback";
import GuardianReviewPageClient from "./guardian-review-page-client";
import { authTitle } from "@/lib/i18n/page-title";

export const generateMetadata = authTitle("guardian");

export default function GuardianReviewPage() {
  return (
    <Suspense fallback={<AuthSearchParamsFallback />}>
      <GuardianReviewPageClient />
    </Suspense>
  );
}
