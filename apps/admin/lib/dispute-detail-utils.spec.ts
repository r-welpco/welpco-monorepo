import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDisputeTimeline, disputeStates, partialRefundCents } from "./dispute-detail-utils";
import type { DisputeItem } from "./services/dispute-service";

test("partial refunds preserve exact cents and reject invalid or excessive amounts", () => {
  assert.equal(partialRefundCents("25", 8500), 2500);
  assert.equal(partialRefundCents("10.03", 8500), 1003);
  assert.equal(partialRefundCents("85.00", 8500), 8500);
  for (const input of ["", "0", "-1", "25.001", "1e1", "85.01", "20abc"]) {
    assert.equal(partialRefundCents(input, 8500), null);
  }
});

test("only open and in-review cases can be resolved", () => {
  assert.deepEqual(Object.keys(disputeStates).filter(
    (key) => disputeStates[key as keyof typeof disputeStates].canResolve,
  ), ["open", "in-review"]);
  assert.match(disputeStates.escalated.message, /escalat/i);
  assert.match(disputeStates.withdrawn.message, /withdr/i);
  assert.match(disputeStates["awaiting-recovery"].message, /transfer/i);
});

test("recording a decision does not mark an unfinished refund resolved", () => {
  const dispute: DisputeItem = {
    id: "case", bookingId: "booking", filerId: "user", filerType: "customer",
    category: "service", subject: "Service", createdAt: "2026-12-01", updatedAt: "2026-12-02",
    status: "awaiting-refund",
    resolution: { id: "decision", resolutionType: "refund", resolvedAt: "2026-12-02" },
  };
  for (const status of ["awaiting-refund", "awaiting-recovery"] as const) {
    const timeline = buildDisputeTimeline({ ...dispute, status });
    assert.ok(timeline.some((event) => event.label === "Decision recorded"));
    assert.ok(!timeline.some((event) => event.tone === "success"));
  }
});
