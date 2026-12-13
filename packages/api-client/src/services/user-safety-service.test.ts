import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient, ApiClientError } from "../client";
import { blockUser, isUserBlockedError, reportUser, unblockUser } from "./user-safety-service";

afterEach(() => vi.restoreAllMocks());

describe("block and report", () => {
  it("blocks and unblocks by user id", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue(null);
    const del = vi.spyOn(apiClient, "delete").mockResolvedValue(null);

    await blockUser("u1");
    await unblockUser("u1");

    expect(post).toHaveBeenCalledWith("/api/users/u1/block", {});
    expect(del).toHaveBeenCalledWith("/api/users/u1/block");
  });

  it("sends only what the report has", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ ticketId: "t1", blocked: false });

    await reportUser("u1", { reason: "other", details: "   ", alsoBlock: false });
    expect(post).toHaveBeenLastCalledWith("/api/users/u1/report", { reason: "other" });

    await reportUser("u1", { reason: "safety", details: " Came early. ", bookingId: "b1", alsoBlock: true });
    expect(post).toHaveBeenLastCalledWith("/api/users/u1/report", {
      reason: "safety",
      details: "Came early.",
      bookingId: "b1",
      alsoBlock: true,
    });
  });

  it("recognises the refusal a block causes", () => {
    expect(isUserBlockedError(new ApiClientError("no", 403, "USER_BLOCKED"))).toBe(true);
    expect(isUserBlockedError(new ApiClientError("no", 403))).toBe(false);
    expect(isUserBlockedError(new Error("offline"))).toBe(false);
  });
});
