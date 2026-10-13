import assert from "node:assert/strict";
import { test } from "node:test";
import { formatPayoutDate, payoutDateOptions, payoutToday } from "./payout-dates";

test("Tuesday offers the missed Monday and the upcoming Monday", () => {
  assert.deepEqual(payoutDateOptions(new Date("2026-10-13T16:00:00Z")), {
    today: "2026-10-13", recentMonday: "2026-10-12", upcomingMonday: "2026-10-19",
  });
});

test("Toronto dates control approval across midnight and daylight saving", () => {
  assert.equal(payoutToday(new Date("2026-11-02T04:59:59Z")), "2026-11-01");
  assert.equal(payoutToday(new Date("2026-11-02T05:00:00Z")), "2026-11-02");
  assert.deepEqual(payoutDateOptions(new Date("2026-11-02T05:00:00Z")), {
    today: "2026-11-02", recentMonday: "2026-11-02", upcomingMonday: "2026-11-02",
  });
});

test("payout dates render as calendar dates without a timezone day shift", () => {
  assert.equal(formatPayoutDate("2026-10-19"), "October 19, 2026");
});
