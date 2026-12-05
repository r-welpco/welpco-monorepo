"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useSetupReadiness } from "@/lib/dashboard/use-setup-readiness";
import { isDashboardHomePath } from "@/lib/dashboard/setup-checklist-navigation";
import type { NextRole } from "./nav";

/** Amber strip shown on every screen until the required setup steps are done. */
export function NextSetupBanner({ role }: { role: NextRole }) {
  const pathname = usePathname();
  const t = useTranslations("dashboard.setup.headerBanner");
  const { isLoading, requiredIncomplete, completedRequired, totalRequired, nextTask } =
    useSetupReadiness(role);

  if (isLoading || !requiredIncomplete || !nextTask) return null;

  return (
    <div className="nx-banner" role="status">
      <div className="nx-banner-inner">
        <span className="nx-grow" style={{ flexBasis: 260 }}>
          {role === "customer" ? t("customer") : t("welper")}{" "}
          {t("progress", { done: completedRequired, total: totalRequired })}
        </span>
        {isDashboardHomePath(pathname) ? null : (
          <Link href="/dashboard">{t("viewChecklist")}</Link>
        )}
      </div>
    </div>
  );
}
