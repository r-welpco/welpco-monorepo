import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { HomeScreen } from "@/components/next/screens/home/home-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("home", "today");

export default async function NextDashboardPage() {
  const user = await requireOnboardingComplete();
  if (!user) return null;
  return <HomeScreen user={user} />;
}
