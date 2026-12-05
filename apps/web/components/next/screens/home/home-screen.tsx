"use client";

import { Page, PageHeader } from "@/components/next/ui";
import type { DashboardServerUser } from "@/lib/hooks/use-dashboard-user";

export function HomeScreen({ user }: { user: DashboardServerUser }) {
  return (
    <Page>
      <PageHeader title={user.email} />
    </Page>
  );
}
