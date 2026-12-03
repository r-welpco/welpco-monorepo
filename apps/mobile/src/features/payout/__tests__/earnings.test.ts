import { earningDate } from "../earnings";

describe("earningDate", () => {
  it("shows when a paid line was sent", () => {
    expect(earningDate({ status: "paid", paidAt: "2026-12-07T14:03:00.000Z", expectedPayoutDate: null })).toEqual({
      kind: "paid",
      date: "2026-12-07",
    });
  });

  it("shows when an upcoming line is expected", () => {
    for (const status of ["pending", "scheduled", "delayed"] as const) {
      expect(earningDate({ status, paidAt: null, expectedPayoutDate: "2026-12-14" })).toEqual({
        kind: "expected",
        date: "2026-12-14",
      });
    }
  });

  it("has no date for a line on hold or with nothing known", () => {
    expect(earningDate({ status: "on_hold", paidAt: null, expectedPayoutDate: "2026-12-14" })).toBeNull();
    expect(earningDate({ status: "paid", paidAt: null, expectedPayoutDate: null })).toBeNull();
    expect(earningDate({ status: "pending", paidAt: null, expectedPayoutDate: null })).toBeNull();
  });
});
