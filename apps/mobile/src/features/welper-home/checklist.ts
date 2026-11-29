/**
 * Where each welper go-live checklist task opens (docs/mobile-phase-3-plan.md,
 * W-D6). Normalizing and grouping come from `@welpco/domain`
 * (`normalizeWelperSetupChecklist`, `buildWelperSetupGroupedView`). Pure, so
 * it is unit tested.
 */
import type { WelperSetupTaskDto, WelperSetupTaskId } from "@welpco/types";

/** Screens the app builds natively (W-D6). */
export type NativeSetupHref =
  | "/verify-email"
  | "/account/availability"
  | "/account/payout"
  | "/account/welper-profile"
  | "/account/services"
  | "/account/service-area"
  | "/account/background-check";

export type SetupTaskTarget = { kind: "native"; href: NativeSetupHref } | { kind: "web"; path: string };

const NATIVE_TASKS: Partial<Record<WelperSetupTaskId, NativeSetupHref>> = {
  emailVerification: "/verify-email",
  welperAvailability: "/account/availability",
  welperPayout: "/account/payout",
  welperServiceArea: "/account/service-area",
  welperOffering: "/account/services",
  welperBackgroundCheck: "/account/background-check",
  optionalProfile: "/account/welper-profile",
};

/** Web dashboard tab per task, when the BFF's href is missing or not a dashboard route. */
const WEB_TASK_PATHS: Partial<Record<WelperSetupTaskId, string>> = {
  welperServiceArea: "/dashboard/profile?tab=serviceArea",
  welperOffering: "/dashboard/profile?tab=offerings",
  welperBackgroundCheck: "/dashboard/profile?tab=backgroundCheck",
  welperGuardian: "/dashboard/profile?tab=guardian",
  optionalProfile: "/dashboard/profile?tab=profile",
};

/** Where tapping a checklist row goes: a native screen, or a web dashboard tab. */
export function setupTaskTarget(task: Pick<WelperSetupTaskDto, "id" | "href">): SetupTaskTarget {
  const native = NATIVE_TASKS[task.id];
  if (native) return { kind: "native", href: native };
  const href = task.href?.trim();
  if (href && href.startsWith("/dashboard")) return { kind: "web", path: href };
  return { kind: "web", path: WEB_TASK_PATHS[task.id] ?? "/dashboard" };
}

/** Web dashboard tabs the Account tab links to (Release 2 builds them natively). */
export const WEB_PROFILE_TABS = {
  profile: "/dashboard/profile?tab=profile",
  offerings: "/dashboard/profile?tab=offerings",
  serviceArea: "/dashboard/profile?tab=serviceArea",
  backgroundCheck: "/dashboard/profile?tab=backgroundCheck",
} as const;

/**
 * Absolute web URL for a path. Mirrors web's `resolveAppHref`: dashboard
 * routes are not under `[locale]` (the dashboard follows the account's
 * language), so only other pages get the `/fr` prefix.
 */
export function webUrl(base: string, path: string, locale: string): string {
  const pathname = path.split(/[?#]/)[0] ?? path;
  const isDashboard = pathname.startsWith("/dashboard") || pathname.startsWith("/welper/");
  const prefix = locale === "fr" && !isDashboard ? "/fr" : "";
  return `${base.replace(/\/+$/, "")}${prefix}${path}`;
}
