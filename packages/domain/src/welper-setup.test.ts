import { describe, expect, it } from "vitest";
import { normalizeWelperSetupChecklist } from "./normalize-welper-setup-checklist";
import { buildWelperSetupGroupedView, firstPendingWelperSectionATask } from "./welper-setup-groups";
import { getWelperSetupProgress } from "./welper-setup-progress";
import type { WelperSetupTask } from "./welper-setup-types";

const task = (id: WelperSetupTask["id"], completed: boolean, required = true): WelperSetupTask => ({
  id,
  label: id,
  href: `/${id}`,
  required,
  completed,
});

describe("normalizeWelperSetupChecklist", () => {
  it("puts email verification first and makes the profile photo required", () => {
    const result = normalizeWelperSetupChecklist(
      {
        setupTasks: [
          task("welperOffering", true),
          { ...task("optionalProfile", true, false), label: "" },
          task("emailVerification", false),
        ],
        setupComplete: false,
        discoverable: true,
      },
      true,
    );
    expect(result.setupTasks.map((t) => t.id)).toEqual(["emailVerification", "welperOffering", "optionalProfile"]);
    expect(result.setupTasks[0]).toMatchObject({ completed: true, label: "Verify your email", href: "/verification" });
    expect(result.setupTasks[2]).toMatchObject({ required: true, label: "Profile photo" });
    expect(result.setupComplete).toBe(true);
    expect(result.allSetupComplete).toBe(true);
    expect(result.discoverable).toBe(true);
  });

  it("is incomplete while email is unverified and keeps a BFF allSetupComplete", () => {
    const result = normalizeWelperSetupChecklist(
      { setupTasks: [task("welperOffering", true)], setupComplete: true, allSetupComplete: true, discoverable: false },
      false,
    );
    expect(result.setupComplete).toBe(false);
    expect(result.allSetupComplete).toBe(true);
  });

  it("derives allSetupComplete when the BFF omits it (optional tasks count)", () => {
    const result = normalizeWelperSetupChecklist(
      { setupTasks: [task("welperBackgroundCheck", false, false)], setupComplete: true, discoverable: true },
      true,
    );
    expect(result.setupComplete).toBe(true);
    expect(result.allSetupComplete).toBe(false);
  });
});

describe("buildWelperSetupGroupedView", () => {
  it("numbers go-live steps, then payout, then trust", () => {
    const view = buildWelperSetupGroupedView([
      task("welperBackgroundCheck", false, false),
      task("welperPayout", false),
      task("welperAvailability", true),
      task("emailVerification", true),
      task("welperOffering", true),
    ]);
    expect(view.goLive.tasks.map((t) => [t.id, t.stepNumber])).toEqual([
      ["emailVerification", 1],
      ["welperOffering", 2],
      ["welperAvailability", 3],
    ]);
    expect(view.goLive).toMatchObject({ completedCount: 3, totalCount: 3, complete: true });
    expect(view.payout?.tasks.map((t) => t.stepNumber)).toEqual([4]);
    expect(view.trust?.tasks.map((t) => t.stepNumber)).toEqual([5]);
    expect(view.sectionAComplete).toBe(true);
    expect(view.allComplete).toBe(false);
  });

  it("returns null sections when their tasks are absent and starts payout at 6 with no go-live tasks", () => {
    const view = buildWelperSetupGroupedView([task("welperPayout", true)]);
    expect(view.goLive).toMatchObject({ totalCount: 0, complete: false });
    expect(view.payout?.tasks[0]?.stepNumber).toBe(6);
    expect(view.trust).toBeNull();
    expect(buildWelperSetupGroupedView([]).payout).toBeNull();
  });

  it("finds the first pending go-live task in display order", () => {
    const tasks = [task("welperAvailability", false), task("optionalProfile", false), task("emailVerification", true)];
    expect(firstPendingWelperSectionATask(tasks)?.id).toBe("optionalProfile");
    expect(firstPendingWelperSectionATask([task("welperPayout", false)])).toBeUndefined();
  });
});

describe("getWelperSetupProgress", () => {
  it("lists pending required tasks while required work remains", () => {
    const progress = getWelperSetupProgress([
      task("welperOffering", false),
      task("emailVerification", true),
      task("welperBackgroundCheck", false, false),
    ]);
    expect(progress.requiredComplete).toBe(false);
    expect(progress.allComplete).toBe(false);
    expect(progress.requiredTasks.map((t) => t.id)).toEqual(["welperOffering", "emailVerification"]);
    expect(progress.pendingOptionalTasks.map((t) => t.id)).toEqual(["welperBackgroundCheck"]);
    expect(progress.pendingActionTasks.map((t) => t.id)).toEqual(["welperOffering"]);
  });

  it("switches to pending optional tasks once required work is done", () => {
    const progress = getWelperSetupProgress([task("welperOffering", true), task("welperBackgroundCheck", false, false)]);
    expect(progress.requiredComplete).toBe(true);
    expect(progress.pendingActionTasks.map((t) => t.id)).toEqual(["welperBackgroundCheck"]);
  });

  it("is all complete when every task is done", () => {
    const progress = getWelperSetupProgress([task("welperOffering", true), task("welperBackgroundCheck", true, false)]);
    expect(progress).toMatchObject({ requiredComplete: true, allComplete: true, pendingActionTasks: [] });
  });
});
