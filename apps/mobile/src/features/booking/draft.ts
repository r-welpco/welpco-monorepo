import { type BookingSearch, fromMinutes, MINUTES_PER_DAY, snapToStep, toMinutes } from "@welpco/domain";

/**
 * Booking draft for the 3-step flow (docs/mobile-phase-2-plan.md, D4):
 * service → when → review. Pure state + reducer so the rules are testable
 * without rendering; the `book/_layout.tsx` provider holds one per modal.
 */

export type AnswerValue = string | number | boolean;
export type Answers = Record<string, AnswerValue>;

/** Grid for start/end times (TimeField's default interval). */
export const TIME_STEP_MINUTES = 15;
/** End time suggested after a start is picked. */
export const DEFAULT_DURATION_MINUTES = 120;
/** Latest end time a same-day booking can have ("23:45"); "24:00" isn't valid HH:mm. */
export const LATEST_END_MINUTES = MINUTES_PER_DAY - TIME_STEP_MINUTES;
export const NOTES_MAX_LENGTH = 2000;

/** "none" is a one-time booking; "1" and "2" repeat every week or every two weeks. */
export type RepeatEvery = "none" | "1" | "2";
/** Until stopped, after a number of visits, or on a date. */
export type RepeatEnds = "open" | "4" | "8" | "12" | "date";

export interface BookingDraft {
  welperId: string | null;
  offeringId: string | null;
  /** Service type: the offering subcategory (or the offering's own category). */
  categoryId: string | null;
  answers: Answers;
  search?: BookingSearch;
  /** YYYY-MM-DD, device-local calendar. */
  date: string | null;
  /** HH:mm */
  startTime: string | null;
  /** HH:mm */
  endTime: string | null;
  /** True once the customer picked the end time themselves (stop auto-suggesting it). */
  endEdited: boolean;
  notes: string;
  repeatEvery: RepeatEvery;
  repeatEnds: RepeatEnds;
  /** YYYY-MM-DD, used when `repeatEnds` is "date". */
  repeatEndDate: string | null;
  /** BFF message for a slot the BFF rejected at submit, shown on the "When" step. */
  slotError: string | null;
  /** The customer changed something: closing the flow asks before discarding. */
  touched: boolean;
  /** The request was created: nothing left to discard. */
  submitted: boolean;
}

export const EMPTY_DRAFT: BookingDraft = {
  welperId: null,
  offeringId: null,
  categoryId: null,
  answers: {},
  date: null,
  startTime: null,
  endTime: null,
  endEdited: false,
  notes: "",
  repeatEvery: "none",
  repeatEnds: "open",
  repeatEndDate: null,
  slotError: null,
  touched: false,
  submitted: false,
};

export type DraftAction =
  | { type: "start"; welperId: string; offeringId?: string | null; typeId?: string; search?: BookingSearch }
  /** `auto`: chosen by the app (single option, preselected), not by the customer. */
  | { type: "selectOffering"; offeringId: string | null; auto?: boolean }
  | { type: "selectCategory"; categoryId: string | null; auto?: boolean }
  | { type: "setAnswer"; questionId: string; value: AnswerValue }
  | { type: "setDate"; date: string }
  | { type: "clearTimes" }
  | { type: "setStartTime"; time: string; duration?: number }
  | { type: "setEndTime"; time: string }
  /** Fill start/end from one of the welper's hours (chip tap). */
  | { type: "useSlot"; startTime: string; endTime: string }
  | { type: "setNotes"; notes: string }
  | { type: "setRepeatEvery"; every: RepeatEvery }
  | { type: "setRepeatEnds"; ends: RepeatEnds }
  | { type: "setRepeatEndDate"; date: string }
  | { type: "slotRejected"; message: string }
  | { type: "touch" }
  | { type: "submitted" };

function snapTime(time: string): string | null {
  const minutes = toMinutes(time);
  if (minutes === null) return null;
  return fromMinutes(Math.min(snapToStep(minutes, TIME_STEP_MINUTES), LATEST_END_MINUTES));
}

/** Start + 2 h on the 15-minute grid, capped at 23:45 so it stays the same day. */
export function suggestedEndTime(startTime: string): string | null {
  const start = toMinutes(startTime);
  if (start === null) return null;
  const end = Math.min(snapToStep(start + DEFAULT_DURATION_MINUTES, TIME_STEP_MINUTES), LATEST_END_MINUTES);
  return fromMinutes(end);
}

/**
 * Times for a tap on one of the welper's hours: start at the slot start and
 * suggest 2 h, without running past the slot's end.
 */
export function timesForSlot(slot: { startTime: string; endTime: string }): {
  startTime: string;
  endTime: string;
} | null {
  const start = toMinutes(slot.startTime);
  let slotEnd = toMinutes(slot.endTime);
  if (start === null || slotEnd === null) return null;
  // "00:00" as an end means midnight at the end of the day.
  if (slotEnd === 0 && start > 0) slotEnd = MINUTES_PER_DAY;
  const snappedStart = Math.ceil(start / TIME_STEP_MINUTES) * TIME_STEP_MINUTES;
  const end = Math.min(snappedStart + DEFAULT_DURATION_MINUTES, slotEnd, LATEST_END_MINUTES);
  const snappedEnd = Math.floor(end / TIME_STEP_MINUTES) * TIME_STEP_MINUTES;
  if (snappedEnd <= snappedStart) return null;
  return { startTime: fromMinutes(snappedStart), endTime: fromMinutes(snappedEnd) };
}

/** Booking length in minutes, or null until both times make a positive window. */
export function draftDurationMinutes(draft: Pick<BookingDraft, "startTime" | "endTime">): number | null {
  const start = toMinutes(draft.startTime);
  const end = toMinutes(draft.endTime);
  if (start === null || end === null || end <= start) return null;
  return end - start;
}

/** Whether closing the flow should ask before throwing the draft away. */
export function isDraftDirty(draft: BookingDraft, promoCode = ""): boolean {
  return !draft.submitted && (draft.touched || promoCode.trim() !== "");
}

export function bookingDraftReducer(state: BookingDraft, action: DraftAction): BookingDraft {
  switch (action.type) {
    case "start":
      if (state.welperId === action.welperId) return state;
      return {
        ...EMPTY_DRAFT,
        welperId: action.welperId,
        offeringId: action.offeringId ?? null,
        categoryId: action.typeId ?? null,
        search: action.search,
        date: action.search?.date ?? null,
        startTime: action.search?.startTime ?? null,
        endTime: action.search?.endTime ?? null,
        endEdited: !!action.search?.endTime,
      };

    case "selectOffering":
      if (state.offeringId === action.offeringId) return state;
      // A different offering has different service types and questions.
      return {
        ...state,
        offeringId: action.offeringId,
        categoryId: null,
        answers: {},
        touched: state.touched || !action.auto,
      };

    case "selectCategory":
      if (state.categoryId === action.categoryId) return state;
      return {
        ...state,
        categoryId: action.categoryId,
        answers: {},
        touched: state.touched || !action.auto,
      };

    case "setAnswer":
      return {
        ...state,
        answers: { ...state.answers, [action.questionId]: action.value },
        touched: true,
      };

    case "setDate":
      return { ...state, date: action.date, slotError: null, touched: true };

    case "clearTimes":
      return { ...state, startTime: null, endTime: null, endEdited: false, slotError: null, touched: true };

    case "setStartTime": {
      const startTime = snapTime(action.time);
      if (!startTime) return state;
      const start = toMinutes(startTime) ?? 0;
      if (action.duration) {
        const until = start + action.duration;
        return {
          ...state, startTime, endTime: until <= LATEST_END_MINUTES ? fromMinutes(until) : null,
          endEdited: false, slotError: null, touched: true,
        };
      }
      const end = toMinutes(state.endTime);
      // Keep a hand-picked end unless the new start makes it impossible.
      const keepEnd = state.endEdited && end !== null && end > start;
      return {
        ...state,
        startTime,
        endTime: keepEnd ? state.endTime : suggestedEndTime(startTime),
        endEdited: keepEnd,
        slotError: null,
        touched: true,
      };
    }

    case "setEndTime": {
      const endTime = snapTime(action.time);
      if (!endTime) return state;
      return { ...state, endTime, endEdited: true, slotError: null, touched: true };
    }

    case "useSlot":
      return {
        ...state,
        startTime: action.startTime,
        endTime: action.endTime,
        endEdited: false,
        slotError: null,
        touched: true,
      };

    case "setNotes":
      return { ...state, notes: action.notes.slice(0, NOTES_MAX_LENGTH), touched: true };

    case "setRepeatEvery":
      return { ...state, repeatEvery: action.every, touched: true };

    case "setRepeatEnds":
      return { ...state, repeatEnds: action.ends, touched: true };

    case "setRepeatEndDate":
      return { ...state, repeatEndDate: action.date, touched: true };

    case "slotRejected":
      return { ...state, slotError: action.message };

    case "touch":
      return state.touched ? state : { ...state, touched: true };

    case "submitted":
      return { ...state, submitted: true };
  }
}
