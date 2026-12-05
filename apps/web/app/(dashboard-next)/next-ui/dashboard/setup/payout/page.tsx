import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { PayoutSetupScreen } from "@/components/next/screens/setup/payout-screen";

export default async function NextPayoutSetupPage() {
  await requireOnboardingComplete();
  return <PayoutSetupScreen />;
}
