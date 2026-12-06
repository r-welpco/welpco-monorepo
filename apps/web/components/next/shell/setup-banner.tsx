"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useSetupReadiness } from "@/lib/dashboard/use-setup-readiness";
import { isDashboardHomePath } from "@/lib/dashboard/setup-checklist-navigation";
import type { NextRole } from "./nav";

/**
 * Slim progress strip on every screen but Home (which shows the setup path
 * itself) until the required setup steps are done.
 */
export function NextSetupBanner({ role }: { role: NextRole }) {
  const pathname = usePathname();
  const t = useTranslations("next.home.setup.banner");
  const { isLoading, requiredIncomplete, completedRequired, totalRequired, nextTask } =
    useSetupReadiness(role);

  if (isLoading || !requiredIncomplete || !nextTask) return null;
  if (isDashboardHomePath(pathname)) return null;

  const percent = totalRequired > 0 ? Math.round((completedRequired / totalRequired) * 100) : 0;

  return (
    <div className="nx-banner" role="status">
      <div className="nx-banner-inner">
        <span className="nx-banner-track" aria-hidden>
          <span style={{ width: `${percent}%` }} />
        </span>
        <span className="nx-grow" style={{ flexBasis: 220 }}>
          {t(role === "customer" ? "customer" : "welper", {
            done: completedRequired,
            total: totalRequired,
          })}
        </span>
        <Link href="/dashboard">{t("continue")}</Link>
      </div>
    </div>
  );
}
