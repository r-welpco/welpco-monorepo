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

  it("opens the BFF's dashboard href for the rest, with a per-task fallback", () => {
    expect(setupTaskTarget(task("welperOffering", false, true, "/dashboard/profile?tab=offerings"))).toEqual({
      kind: "web",
      path: "/dashboard/profile?tab=offerings",
    });
    expect(setupTaskTarget(task("optionalProfile", false, true, "profile"))).toEqual({
      kind: "web",
      path: "/dashboard/profile?tab=profile",
    });
    expect(setupTaskTarget(task("welperBackgroundCheck", false, false))).toEqual({
      kind: "web",
      path: "/dashboard/profile?tab=backgroundCheck",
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
      ["optionalProfile", { kind: "web", path: "/dashboard/profile?tab=profile" }],
      ["welperOffering", { kind: "web", path: "/dashboard/profile?tab=offerings" }],
      ["welperAvailability", { kind: "native", href: "/account/availability" }],
    ]);
    expect(groups.payout?.tasks.map((t) => setupTaskTarget(t))).toEqual([{ kind: "native", href: "/account/payout" }]);
  });
});
