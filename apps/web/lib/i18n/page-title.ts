import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { readGeoFromHeaders } from "@/i18n/geo";
import type { Locale } from "@/i18n/routing";
import { getServerSession } from "@/lib/auth/server-auth";
import { resolveLocaleFromCookie } from "@/lib/i18n/load-messages";
import { nextMessages } from "@/messages/next";

type TitleKey = keyof (typeof nextMessages)["en"]["shell"]["titles"];

const titled = (locale: Locale, key: TitleKey): Metadata => ({
  title: `${nextMessages[locale].shell.titles[key]} | Welpco`,
});

/** The language of a signed-in page, whose address carries none: the cookie, else the visitor's region. */
export async function dashboardLocale(): Promise<Locale> {
  const cookieStore = await cookies();
  return resolveLocaleFromCookie(
    cookieStore.get("NEXT_LOCALE")?.value,
    readGeoFromHeaders(await headers()),
  );
}

/** Browser tab title of a signed-in page; `welperKey` where Welpers know the page by another name. */
export function pageTitle(key: TitleKey, welperKey: TitleKey = key) {
  return async (): Promise<Metadata> => {
    const [locale, session] = await Promise.all([dashboardLocale(), getServerSession()]);
    return titled(locale, session.user?.role === "welper" ? welperKey : key);
  };
}

/** Browser tab title of a sign-in or sign-up page. */
export function authTitle(key: TitleKey) {
  return async ({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> =>
    titled((await params).locale === "fr" ? "fr" : "en", key);
}
