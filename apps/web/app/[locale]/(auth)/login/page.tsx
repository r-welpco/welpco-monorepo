import { Suspense } from "react";
import { AuthSearchParamsFallback } from "@/components/layout/auth-search-params-fallback";
import LoginPageClient from "./login-page-client";
import { authTitle } from "@/lib/i18n/page-title";

export const generateMetadata = authTitle("login");

export default function LoginPage() {
  return (
    <Suspense fallback={<AuthSearchParamsFallback />}>
      <LoginPageClient />
    </Suspense>
  );
}
