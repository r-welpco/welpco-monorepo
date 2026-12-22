import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { PayoutSetupScreen } from "@/components/next/screens/setup/payout-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("payout");

export default async function NextPayoutSetupPage() {
  await requireOnboardingComplete();
  return <PayoutSetupScreen />;
}
