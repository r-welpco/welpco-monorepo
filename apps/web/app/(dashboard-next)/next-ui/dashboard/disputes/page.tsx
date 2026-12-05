import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { DisputesScreen } from "@/components/next/screens/disputes/disputes-screen";

export default async function NextDisputesPage() {
  await requireOnboardingComplete();
  return <DisputesScreen />;
}
