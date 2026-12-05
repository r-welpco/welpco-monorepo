import { requireRole } from "@/lib/auth/server-auth";
import { ShareScreen } from "@/components/next/screens/share/share-screen";

/** Share hub (welper-only): non-welpers bounce to /dashboard, as in the classic route. */
export default async function NextSharePage() {
  const user = await requireRole("welper");
  if (!user) return null;

  return <ShareScreen user={user} />;
}
