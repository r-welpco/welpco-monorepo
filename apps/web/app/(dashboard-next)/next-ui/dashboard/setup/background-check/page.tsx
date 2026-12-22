import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { BackgroundCheckSetupScreen } from "@/components/next/screens/setup/background-check-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("backgroundCheck");

export default async function NextBackgroundCheckSetupPage() {
  await requireOnboardingComplete();
  return <BackgroundCheckSetupScreen />;
}
