"use client";

import { useDashboardUser, type DashboardServerUser } from "@/lib/hooks/use-dashboard-user";
import { CustomerProfile } from "./customer-profile";
import { WelperProfile } from "./welper-profile";
import "./profile.css";

/** `/dashboard/profile` — customer profile, or the welper profile editor. */
export function ProfileScreen({ user: serverUser }: { user: DashboardServerUser }) {
  const { user } = useDashboardUser(serverUser);
  if (user.role === "customer") return <CustomerProfile userId={user.id} />;
  return <WelperProfile userId={user.id} />;
}
