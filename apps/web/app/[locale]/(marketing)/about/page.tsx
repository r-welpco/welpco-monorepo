import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { marketingPageMetadata } from "@/lib/seo/marketing-metadata";
import { AboutPage } from "@/components/features/marketing/pages/about-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.about");
  const locale = await getLocale();

  return marketingPageMetadata({
    path: "/about",
    locale,
    title: t("meta.title"),
    description: t("meta.description"),
  });
}

export default function MarketingAboutRoute() {
  return <AboutPage />;
}
