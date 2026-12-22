import { MarketplaceScreen } from "@/components/next/screens/marketplace/marketplace-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("posts", "findJobs");

export default function NextMarketplacePage() {
  return <MarketplaceScreen />;
}
