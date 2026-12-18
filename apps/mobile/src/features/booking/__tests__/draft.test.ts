import {
  bookingDraftReducer,
  draftDurationMinutes,
  EMPTY_DRAFT,
  isDraftDirty,
  NOTES_MAX_LENGTH,
  suggestedEndTime,
  timesForSlot,
  type BookingDraft,
  type DraftAction,
} from "../draft";

const run = (actions: DraftAction[], from: BookingDraft = EMPTY_DRAFT) => actions.reduce(bookingDraftReducer, from);

describe("booking draft reducer", () => {
  it("preserves the chosen duration when moving a visit and never rolls into tomorrow", () => {
    expect(run([{ type: "setStartTime", time: "09:30", duration: 90 }]).endTime).toBe("11:00");
    expect(run([{ type: "setStartTime", time: "22:30", duration: 90 }]).endTime).toBeNull();
  });

  it("prefills one visit without dirtying the draft or overwriting later edits", () => {
    const search = { postalCode: "H2X 1Y4", date: "2030-01-21", startTime: "09:00", endTime: "11:00" };
    const start = { type: "start", welperId: "w1", search } as const;
    const initial = run([start]);
    expect(draftDurationMinutes(initial)).toBe(120);
    expect(isDraftDirty(initial)).toBe(false);
    const edited = run([{ type: "setDate", date: "2030-01-22" }, start], initial);
    expect(edited.date).toBe("2030-01-22");
    expect(edited.search).toEqual(search);
  });

  it("starts a draft for a welper with an optional preselected offering", () => {
    const draft = run([{ type: "start", welperId: "w1", offeringId: "o1" }]);
    expect(draft).toMatchObject({ welperId: "w1", offeringId: "o1", touched: false });
  });

  it("keeps the draft when the same welper starts again, resets for another welper", () => {
    const started = run([
      { type: "start", welperId: "w1" },
      { type: "setNotes", notes: "Gate code 1234" },
    ]);
    expect(bookingDraftReducer(started, { type: "start", welperId: "w1" })).toBe(started);
    expect(bookingDraftReducer(started, { type: "start", welperId: "w2" })).toMatchObject({
      welperId: "w2",
      notes: "",
      touched: false,
    });
  });

  it("changing the offering clears the service type and answers", () => {
    const draft = run([
      { type: "start", welperId: "w1" },
      { type: "selectOffering", offeringId: "o1", auto: true },
      { type: "selectCategory", categoryId: "c1", auto: true },
      { type: "setAnswer", questionId: "q1", value: "yes" },
      { type: "selectOffering", offeringId: "o2" },
    ]);
    expect(draft).toMatchObject({ offeringId: "o2", categoryId: null, answers: {}, touched: true });
  });

  it("changing the service type resets answers", () => {
    const draft = run([
      { type: "selectCategory", categoryId: "c1" },
      { type: "setAnswer", questionId: "q1", value: 3 },
      { type: "selectCategory", categoryId: "c2" },
    ]);
    expect(draft.answers).toEqual({});
    expect(draft.categoryId).toBe("c2");
  });

  it("automatic picks don't count as the customer starting a draft", () => {
    const draft = run([
      { type: "start", welperId: "w1" },
      { type: "selectOffering", offeringId: "o1", auto: true },
      { type: "selectCategory", categoryId: "c1", auto: true },
    ]);
    expect(draft.touched).toBe(false);
    expect(isDraftDirty(draft)).toBe(false);
    expect(isDraftDirty(draft, "WELCOME10")).toBe(true);
  });

  it("suggests an end two hours after the start, snapped to 15 minutes", () => {
    const draft = run([{ type: "setStartTime", time: "09:07" }]);
    expect(draft.startTime).toBe("09:00");
    expect(draft.endTime).toBe("11:00");
    expect(draftDurationMinutes(draft)).toBe(120);
  });

  it("keeps a hand-picked end unless the new start passes it", () => {
    let draft = run([
      { type: "setStartTime", time: "09:00" },
      { type: "setEndTime", time: "14:00" },
      { type: "setStartTime", time: "10:00" },
    ]);
    expect(draft.endTime).toBe("14:00");
    draft = bookingDraftReducer(draft, { type: "setStartTime", time: "15:00" });
    expect(draft.endTime).toBe("17:00");
    expect(draft.endEdited).toBe(false);
  });

  it("never suggests an end past the same day", () => {
    expect(suggestedEndTime("23:00")).toBe("23:45");
    expect(run([{ type: "setStartTime", time: "22:30" }]).endTime).toBe("23:45");
  });

  it("fills times from one of the welper's hours without running past it", () => {
    expect(timesForSlot({ startTime: "09:00", endTime: "17:00" })).toEqual({ startTime: "09:00", endTime: "11:00" });
    expect(timesForSlot({ startTime: "16:10", endTime: "17:30" })).toEqual({ startTime: "16:15", endTime: "17:30" });
    expect(timesForSlot({ startTime: "22:00", endTime: "00:00" })).toEqual({ startTime: "22:00", endTime: "23:45" });
    expect(timesForSlot({ startTime: "10:00", endTime: "10:10" })).toBeNull();
  });

  it("clears a rejected-slot message when the date or time changes", () => {
    const rejected = run([{ type: "setDate", date: "2026-11-09" }, { type: "slotRejected", message: "Not available" }]);
    expect(rejected.slotError).toBe("Not available");
    expect(bookingDraftReducer(rejected, { type: "setStartTime", time: "10:00" }).slotError).toBeNull();
    expect(bookingDraftReducer(rejected, { type: "setDate", date: "2026-11-10" }).slotError).toBeNull();
  });

  it("caps notes at the BFF limit", () => {
    const draft = run([{ type: "setNotes", notes: "x".repeat(NOTES_MAX_LENGTH + 50) }]);
    expect(draft.notes).toHaveLength(NOTES_MAX_LENGTH);
  });

  it("has nothing to discard once submitted", () => {
    const draft = run([{ type: "setNotes", notes: "hi" }, { type: "submitted" }]);
    expect(isDraftDirty(draft, "CODE")).toBe(false);
  });

  it("has no duration until the window is positive", () => {
    expect(draftDurationMinutes({ startTime: "10:00", endTime: "09:00" })).toBeNull();
    expect(draftDurationMinutes({ startTime: null, endTime: "09:00" })).toBeNull();
    expect(draftDurationMinutes({ startTime: "08:15", endTime: "09:45" })).toBe(90);
  });
});
