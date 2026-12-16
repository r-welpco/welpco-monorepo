"use client";

import { usePathname } from "next/navigation";
import { QueueBackLink } from "@/components/queue-navigation";

export function ReportNavigation() {
  const path = usePathname();
  if (path === "/reports") return null;
  return <nav aria-label="Report navigation">
    {path.startsWith("/reports/emails/") ?
      <QueueBackLink href="/reports/emails">← Back to sent emails</QueueBackLink> :
      <QueueBackLink href="/reports">← Reports</QueueBackLink>}
  </nav>;
}

export function ReportRetry() {
  return <button type="button" onClick={() => location.reload()}>Retry</button>;
}
