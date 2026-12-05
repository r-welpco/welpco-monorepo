import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { ProfileScreen } from "@/components/next/screens/profile/profile-screen";

export default async function NextProfilePage() {
  const user = await requireOnboardingComplete();
  if (!user) return null;
  return <ProfileScreen user={user} />;
}
