import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { marketingPageMetadata } from "@/lib/seo/marketing-metadata";
import { FAQPage } from "@/components/features/marketing/pages/faq-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.faqPage");
  const locale = await getLocale();

  return marketingPageMetadata({
    path: "/faq",
    locale,
    title: t("meta.title"),
    description: t("meta.description"),
  });
}

export default function MarketingFAQRoute() {
  return <FAQPage />;
}
