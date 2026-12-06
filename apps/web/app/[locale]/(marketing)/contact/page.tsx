import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { marketingPageMetadata } from "@/lib/seo/marketing-metadata";
import { ContactPage } from "@/components/features/marketing/pages/contact-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.contactPage");
  const locale = await getLocale();

  return marketingPageMetadata({
    path: "/contact",
    locale,
    title: t("meta.title"),
    description: t("meta.description"),
  });
}

export default function MarketingContactRoute() {
  return <ContactPage />;
}
