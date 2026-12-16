import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBookingTimeline, paymentIssue } from "./booking-detail-utils";
import type { AdminBookingDetail } from "./services/admin-booking-service";

test("recorded authorization and evidence appear in order without inferring receipt delivery", () => {
  const booking = {
    createdAt: "2026-12-01", acceptedAt: "2026-12-02", paymentAuthorizationLastAttemptAt: "2026-12-03",
    serviceReceipt: { confirmedAt: "2026-12-05", evidenceFiles: [{ key: "private" }] },
  } as AdminBookingDetail;
  const timeline = buildBookingTimeline(booking, { jobs: [], disputes: [{
    id: "case", createdAt: "2026-12-04", respondedAt: "2026-12-06", subject: "Missing item",
    status: "open", evidenceCount: 2, responseEvidenceCount: 0,
  }] });
  assert.deepEqual(timeline.map((e) => e.label), [
    "Created", "Accepted", "Last authorization attempt", "Dispute filed · Missing item · 2 evidence items",
    "Receipt confirmed · 1 evidence item", "Dispute response",
  ]);
});

test("a released hold on a cancelled booking does not ask staff to chase authorization", () => {
  const booking = { status: "cancelled", paymentAuthorizationStatus: "canceled" } as AdminBookingDetail;
  assert.equal(paymentIssue(booking), false);
  assert.equal(paymentIssue({ ...booking, status: "accepted" }), true);
});
