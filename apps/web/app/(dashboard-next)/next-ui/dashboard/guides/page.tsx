import { GuidesScreen } from "@/components/next/screens/guides/guides-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("guides");

export default function NextGuidesPage() {
  return <GuidesScreen />;
}
