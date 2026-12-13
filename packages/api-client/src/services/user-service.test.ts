import { describe, expect, it } from "vitest";
import { ApiClientError } from "../client";
import { accountDeletionBlockersOf } from "./user-service";

describe("accountDeletionBlockersOf", () => {
  it("returns what is in the way when the deletion was refused", () => {
    const error = new ApiClientError("blocked", 409, "ACCOUNT_DELETION_BLOCKED", {
      code: "ACCOUNT_DELETION_BLOCKED",
      blockers: ["active_bookings", "pending_payout"],
    });
    expect(accountDeletionBlockersOf(error)).toEqual(["active_bookings", "pending_payout"]);
  });

  it("returns an empty list when the refusal carries no detail", () => {
    expect(accountDeletionBlockersOf(new ApiClientError("blocked", 409, "ACCOUNT_DELETION_BLOCKED"))).toEqual([]);
  });

  it("returns null for any other error", () => {
    expect(accountDeletionBlockersOf(new ApiClientError("nope", 500))).toBeNull();
    expect(accountDeletionBlockersOf(new Error("offline"))).toBeNull();
  });
});
