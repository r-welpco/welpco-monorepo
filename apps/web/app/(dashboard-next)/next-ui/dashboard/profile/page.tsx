import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { ProfileScreen } from "@/components/next/screens/profile/profile-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("profile");

export default async function NextProfilePage() {
  const user = await requireOnboardingComplete();
  if (!user) return null;
  return <ProfileScreen user={user} />;
}
