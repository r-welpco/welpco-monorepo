import {
  addDays,
  billingWindow,
  buildReceiptPayload,
  extraOverHoldCents,
  formFromSuggestion,
  initialFinishForm,
  previewParams,
  RECEIPT_NOTES_MAX,
  validateFinishForm,
  withStart,
  zonedParts,
  type FinishForm,
} from "../finish-form";

const ZONE = "America/Toronto";
// Scheduled 14:00–17:00 Toronto (EST) on Nov 12 = 19:00–22:00 UTC.
const booking = {
  scheduledDate: "2026-11-12",
  scheduledStartTime: "14:00",
  scheduledEndTime: "17:00",
  timezoneName: ZONE,
};
const NOW = Date.parse("2026-11-12T22:10:00Z"); // 17:10 in Toronto

function form(start: string | null, end: string | null, date: string | null = "2026-11-12"): FinishForm {
  return { date, start, end };
}

describe("zoned helpers", () => {
  it("reads wall-clock parts in the job's zone", () => {
    expect(zonedParts(Date.parse("2026-11-12T19:00:00Z"), ZONE)).toEqual({ date: "2026-11-12", time: "14:00" });
    expect(zonedParts(Date.parse("2026-11-13T04:30:00Z"), ZONE)).toEqual({ date: "2026-11-12", time: "23:30" });
  });

  it("shifts dates across month ends", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
  });
});

describe("billing window", () => {
  it("is the same day when the end is after the start", () => {
    expect(billingWindow(form("14:00", "17:15"), ZONE)).toEqual({
      checkInMs: Date.parse("2026-11-12T19:00:00Z"),
      checkOutMs: Date.parse("2026-11-12T22:15:00Z"),
      minutes: 195,
      overnight: false,
    });
  });

  it("rolls the end to the next day when that stays within 12 hours", () => {
    const window = billingWindow(form("22:00", "01:00"), ZONE);
    expect(window?.overnight).toBe(true);
    expect(window?.minutes).toBe(180);
  });

  it("doesn't roll over past 12 hours (so it reads as end-before-start)", () => {
    const window = billingWindow(form("14:00", "13:00"), ZONE);
    expect(window?.overnight).toBe(false);
    expect(window!.checkOutMs).toBeLessThan(window!.checkInMs);
  });

  it("is null while a field is empty", () => {
    expect(billingWindow(form("14:00", null), ZONE)).toBeNull();
  });
});

describe("prefill and editing", () => {
  it("snaps the suggestion to the 15-minute grid with the 1-hour minimum", () => {
    expect(
      formFromSuggestion(
        { suggestedBillingCheckInAt: "2026-11-12T19:07:00Z", suggestedBillingCheckOutAt: "2026-11-12T19:40:00Z" },
        ZONE,
      ),
    ).toEqual(form("14:00", "15:00"));
  });

  it("pushes the end out to keep 1 hour when the start moves later", () => {
    expect(withStart(form("14:00", "16:00"), "15:30", ZONE)).toEqual(form("15:30", "16:30"));
    expect(withStart(form("14:00", "16:00"), "14:30", ZONE)).toEqual(form("14:30", "16:00"));
    expect(withStart(form(null, null), "14:00", ZONE)).toEqual(form("14:00", "15:00"));
  });
});

describe("initial form", () => {
  it("uses the suggestion when it's billable", () => {
    const suggestion = { suggestedBillingCheckInAt: "2026-11-12T19:00:00Z", suggestedBillingCheckOutAt: "2026-11-12T22:00:00Z" };
    expect(initialFinishForm(suggestion, booking, NOW)).toEqual(form("14:00", "17:00"));
  });

  it("falls back to the scheduled times when the Welper checked in long after the scheduled end", () => {
    // Checked in 23:30 Toronto, finishing at 00:30: past scheduled end + 2 h.
    const late = { suggestedBillingCheckInAt: "2026-11-13T04:30:00Z", suggestedBillingCheckOutAt: "2026-11-13T05:30:00Z" };
    const lateNow = Date.parse("2026-11-13T05:30:00Z");
    expect(initialFinishForm(late, booking, lateNow)).toEqual(form("14:00", "17:00"));
  });
});

describe("validation (BFF receipt rules)", () => {
  const check = (f: FinishForm, now = NOW) => {
    const v = validateFinishForm(f, booking, now);
    return [v.error, v.field];
  };

  it("accepts a normal window", () => {
    expect(check(form("14:00", "17:00"))).toEqual([null, null]);
  });

  it.each([
    [form(null, "17:00", null), "required", "date"],
    [form(null, "17:00"), "required", "start"],
    [form("14:00", null), "required", "end"],
    [form("14:00", "13:00"), "endBeforeStart", "end"],
    [form("14:00", "14:45"), "minDuration", "end"],
    [form("13:00", "13:00", "2026-11-12"), "endBeforeStart", "end"],
    [form("14:00", "14:10"), "minDuration", "end"],
    [form("12:45", "16:00"), "checkInTooEarly", "start"],
    [form("15:00", "19:15"), "checkOutTooLate", "end"],
  ] as const)("%o → %s on %s", (f, error, field) => {
    expect(check(f)).toEqual([error, field]);
  });

  it("caps billing at 12 hours", () => {
    const longJob = { ...booking, scheduledStartTime: "06:00", scheduledEndTime: "20:00" };
    const v = validateFinishForm(form("06:00", "18:15"), longJob, Date.parse("2026-11-13T02:00:00Z"));
    expect(v.error).toBe("maxDuration");
  });

  it("rejects off-grid times", () => {
    expect(check(form("14:05", "17:05"))).toEqual(["grid", "start"]);
  });

  it("rejects a check-out more than 1 hour in the future", () => {
    expect(check(form("14:00", "17:00"), Date.parse("2026-11-12T20:30:00Z"))).toEqual(["checkOutFuture", "end"]);
    expect(check(form("14:00", "16:30"), Date.parse("2026-11-12T20:30:00Z"))).toEqual([null, null]);
  });

  it("skips the schedule rules when the booking has no full schedule", () => {
    const v = validateFinishForm(form("08:00", "10:00"), { ...booking, scheduledEndTime: null }, NOW);
    expect(v.error).toBeNull();
  });
});

describe("payload", () => {
  const valid = validateFinishForm(form("14:00", "17:15"), booking, NOW);

  it("sends both instants as ISO strings, plus trimmed notes", () => {
    expect(buildReceiptPayload(valid, "  Cleaned the balcony too  ")).toEqual({
      billingCheckInAt: "2026-11-12T19:00:00.000Z",
      billingCheckOutAt: "2026-11-12T22:15:00.000Z",
      notes: "Cleaned the balcony too",
    });
  });

  it("omits empty notes and caps long ones", () => {
    expect(buildReceiptPayload(valid, "   ")).not.toHaveProperty("notes");
    expect(buildReceiptPayload(valid, "x".repeat(RECEIPT_NOTES_MAX + 50))?.notes).toHaveLength(RECEIPT_NOTES_MAX);
  });

  it("is null (and asks for no preview) while invalid", () => {
    const invalid = validateFinishForm(form("14:00", "14:30"), booking, NOW);
    expect(buildReceiptPayload(invalid, "")).toBeNull();
    expect(previewParams(invalid)).toBeNull();
  });
});

describe("hold comparison", () => {
  it("reports how far the total goes over the hold", () => {
    expect(extraOverHoldCents(12_000, 4_520)).toBe(7_480);
    expect(extraOverHoldCents(4_000, 4_520)).toBe(0);
    expect(extraOverHoldCents(4_000, null)).toBe(0);
  });
});
