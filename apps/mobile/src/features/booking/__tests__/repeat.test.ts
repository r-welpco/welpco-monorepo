import { EMPTY_DRAFT, bookingDraftReducer } from "../draft";
import { buildRepeatPayload, earliestRepeatEnd, isRepeating, repeatEndProblem } from "../repeat";

const base = { ...EMPTY_DRAFT, date: "2026-12-21" };

describe("recurring booking draft", () => {
  it("is a one-time booking by default", () => {
    expect(isRepeating(base)).toBe(false);
    expect(buildRepeatPayload(base)).toBeNull();
  });

  it("repeats weekly until stopped", () => {
    const draft = bookingDraftReducer(base, { type: "setRepeatEvery", every: "1" });
    expect(draft.touched).toBe(true);
    expect(buildRepeatPayload(draft)).toEqual({ intervalWeeks: 1 });
  });

  it("repeats every two weeks for a number of visits", () => {
    let draft = bookingDraftReducer(base, { type: "setRepeatEvery", every: "2" });
    draft = bookingDraftReducer(draft, { type: "setRepeatEnds", ends: "8" });
    expect(buildRepeatPayload(draft)).toEqual({ intervalWeeks: 2, maxVisits: 8 });
  });

  it("needs an end date that leaves room for a second visit", () => {
    let draft = bookingDraftReducer(base, { type: "setRepeatEvery", every: "2" });
    draft = bookingDraftReducer(draft, { type: "setRepeatEnds", ends: "date" });
    expect(repeatEndProblem(draft)).toBe("missing");
    expect(earliestRepeatEnd(draft)).toBe("2027-01-04");

    draft = bookingDraftReducer(draft, { type: "setRepeatEndDate", date: "2026-12-28" });
    expect(repeatEndProblem(draft)).toBe("tooSoon");
    expect(buildRepeatPayload(draft)).toBeNull();

    draft = bookingDraftReducer(draft, { type: "setRepeatEndDate", date: "2027-02-01" });
    expect(repeatEndProblem(draft)).toBeNull();
    expect(buildRepeatPayload(draft)).toEqual({ intervalWeeks: 2, endDate: "2027-02-01" });
  });
});
