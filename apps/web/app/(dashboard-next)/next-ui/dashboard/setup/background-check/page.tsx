import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { BackgroundCheckSetupScreen } from "@/components/next/screens/setup/background-check-screen";

export default async function NextBackgroundCheckSetupPage() {
  await requireOnboardingComplete();
  return <BackgroundCheckSetupScreen />;
}
