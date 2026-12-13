import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../client";
import { canRespondToDispute, respondToDispute } from "./dispute-service";

afterEach(() => vi.restoreAllMocks());

describe("dispute answer", () => {
  it("sends the trimmed message, and attachments only when there are some", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({});

    await respondToDispute("d1", { message: "  I was there on time.  ", evidence: [] });
    expect(post).toHaveBeenLastCalledWith("/api/disputes/d1/response", { message: "I was there on time." });

    await respondToDispute("d1", { message: "I was there on time.", evidence: [{ type: "file", key: "disputes/u/a.png" }] });
    expect(post).toHaveBeenLastCalledWith("/api/disputes/d1/response", {
      message: "I was there on time.",
      evidence: [{ type: "file", key: "disputes/u/a.png" }],
    });
  });

  it("lets only the other person answer, once, while the report is open", () => {
    const open = { filerId: "reporter", status: "open" as const, response: null };
    expect(canRespondToDispute(open, "other")).toBe(true);
    expect(canRespondToDispute(open, "reporter")).toBe(false);
    expect(canRespondToDispute(open, null)).toBe(false);
    expect(canRespondToDispute({ ...open, status: "resolved" }, "other")).toBe(false);
    expect(
      canRespondToDispute({ ...open, response: { message: "x", respondedAt: "2026-12-13T00:00:00Z" } }, "other"),
    ).toBe(false);
    expect(canRespondToDispute(null, "other")).toBe(false);
  });
});
