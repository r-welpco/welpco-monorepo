import { requireRole } from "@/lib/auth/server-auth";
import { EarningsScreen } from "@/components/next/screens/earnings/earnings-screen";

/** Earnings (welper-only): non-welpers bounce to /dashboard, like the share hub. */
export default async function NextEarningsPage() {
  const user = await requireRole("welper");
  if (!user) return null;

  return <EarningsScreen />;
}
