import { NextIntlClientProvider } from "next-intl";
import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { loadNextMessages } from "@/lib/i18n/load-next-messages";
import { dashboardLocale } from "@/lib/i18n/page-title";
import { NextShell } from "@/components/next/shell/shell";

/**
 * Redesigned dashboard. Reached only through the rewrite in `proxy.ts`; the
 * visitor's URL stays `/dashboard/...`.
 */
export default async function NextDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireOnboardingComplete();
  if (!user) return null;

  const locale = await dashboardLocale();
  const messages = await loadNextMessages(locale);

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <NextShell user={user}>{children}</NextShell>
    </NextIntlClientProvider>
  );
}
