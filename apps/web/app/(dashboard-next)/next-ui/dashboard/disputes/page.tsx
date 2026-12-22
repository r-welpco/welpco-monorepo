import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { DisputesScreen } from "@/components/next/screens/disputes/disputes-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("reports");

export default async function NextDisputesPage() {
  await requireOnboardingComplete();
  return <DisputesScreen />;
}
