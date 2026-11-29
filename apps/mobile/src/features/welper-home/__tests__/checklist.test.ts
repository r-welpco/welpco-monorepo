import type { WelperSetupTaskDto, WelperSetupTaskId } from "@welpco/types";
import { buildWelperSetupGroupedView, normalizeWelperSetupChecklist } from "@welpco/domain";
import { setupTaskTarget, webUrl } from "../checklist";

function task(id: WelperSetupTaskId, completed: boolean, required = true, href = ""): WelperSetupTaskDto {
  return { id, label: id, completed, required, href };
}

describe("setupTaskTarget", () => {
  it("opens native screens for email, availability and payout", () => {
    expect(setupTaskTarget(task("emailVerification", false))).toEqual({ kind: "native", href: "/verify-email" });
    expect(setupTaskTarget(task("welperAvailability", false))).toEqual({ kind: "native", href: "/account/availability" });
    expect(setupTaskTarget(task("welperPayout", false))).toEqual({ kind: "native", href: "/account/payout" });
  });

  it("opens the native screen for profile, services, service area and background check", () => {
    expect(setupTaskTarget(task("welperOffering", false, true, "/dashboard/profile?tab=offerings"))).toEqual({
      kind: "native",
      href: "/account/services",
    });
    expect(setupTaskTarget(task("optionalProfile", false, true, "profile"))).toEqual({
      kind: "native",
      href: "/account/welper-profile",
    });
    expect(setupTaskTarget(task("welperServiceArea", false, true))).toEqual({
      kind: "native",
      href: "/account/service-area",
    });
    expect(setupTaskTarget(task("welperBackgroundCheck", false, false))).toEqual({
      kind: "native",
      href: "/account/background-check",
    });
  });

  it("still opens the web dashboard for tasks with no native screen", () => {
    expect(setupTaskTarget(task("welperGuardian", false, true, "/dashboard/profile?tab=guardian"))).toEqual({
      kind: "web",
      path: "/dashboard/profile?tab=guardian",
    });
    expect(setupTaskTarget(task("welperGuardian", false, true))).toEqual({
      kind: "web",
      path: "/dashboard/profile?tab=guardian",
    });
  });
});

describe("webUrl", () => {
  it("keeps dashboard routes unprefixed and prefixes other pages in French", () => {
    expect(webUrl("https://welpco.com/", "/dashboard/profile?tab=offerings", "fr")).toBe(
      "https://welpco.com/dashboard/profile?tab=offerings",
    );
    expect(webUrl("https://welpco.com", "/legal/terms", "fr")).toBe("https://welpco.com/fr/legal/terms");
    expect(webUrl("https://welpco.com", "/legal/terms", "en")).toBe("https://welpco.com/legal/terms");
  });
});

describe("Today's checklist (shared normalizing + app routing)", () => {
  it("shows email first, requires the photo, and routes each open go-live task", () => {
    const normalized = normalizeWelperSetupChecklist(
      {
        setupTasks: [
          task("welperOffering", false, true, "/dashboard/profile?tab=offerings"),
          task("optionalProfile", false, false, "/dashboard/profile?tab=profile"),
          task("welperAvailability", false),
          task("welperPayout", false, false),
        ],
        setupComplete: true,
        discoverable: false,
      },
      false,
    );
    expect(normalized.setupComplete).toBe(false);
    const groups = buildWelperSetupGroupedView(normalized.setupTasks);
    expect(groups.goLive.tasks.map((t) => [t.id, setupTaskTarget(t)])).toEqual([
      ["emailVerification", { kind: "native", href: "/verify-email" }],
      ["optionalProfile", { kind: "native", href: "/account/welper-profile" }],
      ["welperOffering", { kind: "native", href: "/account/services" }],
      ["welperAvailability", { kind: "native", href: "/account/availability" }],
    ]);
    expect(groups.payout?.tasks.map((t) => setupTaskTarget(t))).toEqual([{ kind: "native", href: "/account/payout" }]);
  });
});
