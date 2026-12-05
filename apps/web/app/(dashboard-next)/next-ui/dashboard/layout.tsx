import { cookies, headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { readGeoFromHeaders } from "@/i18n/geo";
import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { resolveLocaleFromCookie } from "@/lib/i18n/load-messages";
import { loadNextMessages } from "@/lib/i18n/load-next-messages";
import { NextShell } from "@/components/next/shell/shell";

const LOCALE_COOKIE = "NEXT_LOCALE";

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

  const cookieStore = await cookies();
  const { country, region } = readGeoFromHeaders(await headers());
  const locale = resolveLocaleFromCookie(cookieStore.get(LOCALE_COOKIE)?.value, {
    country,
    region,
  });
  const messages = await loadNextMessages(locale);

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <NextShell user={user}>{children}</NextShell>
    </NextIntlClientProvider>
  );
}
