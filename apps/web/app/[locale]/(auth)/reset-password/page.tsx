import { Suspense } from "react";
import { AuthSearchParamsFallback } from "@/components/layout/auth-search-params-fallback";
import ResetPasswordPageClient from "./reset-password-page-client";
import { authTitle } from "@/lib/i18n/page-title";

export const generateMetadata = authTitle("resetPassword");

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthSearchParamsFallback />}>
      <ResetPasswordPageClient />
    </Suspense>
  );
}
