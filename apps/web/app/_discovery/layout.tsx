import { cookies, headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { LocaleDocumentLang } from "@/components/providers/locale-document-lang";
import { readGeoFromHeaders } from "@/i18n/geo";
import { loadMessages, resolveLocaleFromCookie } from "@/lib/i18n/load-messages";
import { loadNextMessages } from "@/lib/i18n/load-next-messages";
import { resolveUiVersion, UI_VERSION_COOKIE } from "@/lib/ui-version";
import { DiscoveryVersion } from "./frame";

/** Both profile URLs and public search follow the same switch as sign-in. */
export default async function DiscoveryLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const version = resolveUiVersion(store.get(UI_VERSION_COOKIE)?.value);
  const locale = resolveLocaleFromCookie(
    store.get("NEXT_LOCALE")?.value,
    readGeoFromHeaders(await headers()),
  );
  const messages = await (version === "next" ? loadNextMessages : loadMessages)(locale);

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <LocaleDocumentLang locale={locale} />
      <DiscoveryVersion version={version}>{children}</DiscoveryVersion>
    </NextIntlClientProvider>
  );
}
