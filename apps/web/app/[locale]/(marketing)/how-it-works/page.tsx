import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { marketingPageMetadata } from "@/lib/seo/marketing-metadata";
import { HowItWorksPage } from "@/components/features/marketing/pages/how-it-works-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.howItWorksPage");
  const locale = await getLocale();

  return marketingPageMetadata({
    path: "/how-it-works",
    locale,
    title: t("meta.title"),
    description: t("meta.description"),
  });
}

export default function MarketingHowItWorksRoute() {
  return <HowItWorksPage />;
}
