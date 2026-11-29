import { describe, expect, it } from "vitest";
import { buildCustomerSetupGroupedView, firstPendingSectionATask } from "./customer-setup-groups";
import type { CustomerSetupTask } from "./customer-setup-types";
import { normalizeCustomerSetupChecklist } from "./normalize-customer-setup-checklist";

const task = (id: CustomerSetupTask["id"], completed: boolean, required = true): CustomerSetupTask => ({
  id,
  label: id,
  href: `/${id}`,
  required,
  completed,
});

describe("normalizeCustomerSetupChecklist", () => {
  it("puts email verification first and makes the address required", () => {
    const result = normalizeCustomerSetupChecklist(
      {
        setupTasks: [
          task("customerPayment", true),
          { ...task("optionalProfile", true, false), label: "" },
          task("emailVerification", false),
        ],
        setupComplete: false,
      },
      true,
    );
    expect(result.setupTasks.map((t) => t.id)).toEqual(["emailVerification", "customerPayment", "optionalProfile"]);
    expect(result.setupTasks[0]).toMatchObject({ completed: true, label: "Verify your email", href: "/verification" });
    expect(result.setupTasks[2]).toMatchObject({ required: true, label: "Home address" });
    expect(result.setupComplete).toBe(true);
  });

  it("is incomplete while email is unverified", () => {
    const result = normalizeCustomerSetupChecklist({ setupTasks: [task("optionalProfile", true)], setupComplete: true }, false);
    expect(result.setupComplete).toBe(false);
  });
});

describe("buildCustomerSetupGroupedView", () => {
  it("numbers account steps then payment", () => {
    const view = buildCustomerSetupGroupedView([
      task("customerPayment", false),
      task("optionalProfile", true),
      task("emailVerification", true),
    ]);
    expect(view.account.tasks.map((t) => [t.id, t.stepNumber])).toEqual([
      ["emailVerification", 1],
      ["optionalProfile", 2],
    ]);
    expect(view.bookingPayment?.tasks.map((t) => [t.id, t.stepNumber])).toEqual([["customerPayment", 3]]);
    expect(view.sectionAComplete).toBe(true);
    expect(view.allComplete).toBe(false);
    expect(view.account.completedCount).toBe(2);
  });

  it("omits the payment section when absent", () => {
    const view = buildCustomerSetupGroupedView([task("emailVerification", false)]);
    expect(view.bookingPayment).toBeNull();
    expect(view.account.complete).toBe(false);
  });

  it("starts payment at step 3 with no account tasks", () => {
    const view = buildCustomerSetupGroupedView([task("customerPayment", false)]);
    expect(view.account.complete).toBe(false);
    expect(view.bookingPayment?.tasks[0]?.stepNumber).toBe(3);
  });
});

describe("firstPendingSectionATask", () => {
  it("returns the first incomplete account task", () => {
    expect(firstPendingSectionATask([task("optionalProfile", false), task("emailVerification", true)])?.id).toBe(
      "optionalProfile",
    );
    expect(firstPendingSectionATask([task("emailVerification", true), task("customerPayment", false)])).toBeUndefined();
  });
});
