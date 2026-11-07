/**
 * Finish job form (W-D3): billed start and end as wall-clock times in the
 * job's time zone, validated with the BFF's receipt rules, then turned into
 * the receipt payload. Pure and tested.
 *
 * The form holds one date (the day work started) and two `HH:mm` times. An
 * end time at or before the start means the next day, as long as that stays
 * within the 12-hour maximum.
 */
import type { BookingItem, SubmitServiceReceiptParams } from "@welpco/api-client/services/booking-service";
import {
  MIN_BOOKING_DURATION_MINUTES,
  RECEIPT_BILLING_STEP_MINUTES,
  snapReceiptBillingWindow,
} from "@welpco/domain";
import { zonedStartMs } from "@/features/bookings/schedule";

/** BFF MAX_RECEIPT_BILLING_MINUTES. */
export const MAX_BILLING_MINUTES = 12 * 60;
/** Billing check-in may start this long before the scheduled start (BFF SERVICE_START_EARLY_WINDOW_MINUTES). */
export const BILLING_EARLY_START_MINUTES = 60;
/** Billing check-out may end this long after the scheduled end (BFF RECEIPT_SCHEDULE_GRACE_AFTER_MINUTES). */
export const BILLING_LATE_END_MINUTES = 120;
/** Check-out may be at most this far in the future (BFF RECEIPT_CHECKOUT_FUTURE_GRACE_MINUTES). */
export const BILLING_FUTURE_GRACE_MINUTES = 60;
/** BFF SubmitServiceReceiptDto notes limit. */
export const RECEIPT_NOTES_MAX = 2000;

const MINUTE = 60_000;

export interface FinishForm {
  /** Day the work started, `YYYY-MM-DD` in the job's zone. */
  date: string | null;
  /** `HH:mm` in the job's zone. */
  start: string | null;
  end: string | null;
}

export const EMPTY_FINISH_FORM: FinishForm = { date: null, start: null, end: null };

const pad = (n: number) => String(n).padStart(2, "0");

/** Wall-clock date and time of an instant in `timeZone` (device zone when missing or unknown). */
export function zonedParts(ms: number, timeZone: string | null | undefined): { date: string; time: string } {
  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  };
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", { ...options, ...(timeZone ? { timeZone } : {}) }).formatToParts(new Date(ms));
  } catch {
    parts = new Intl.DateTimeFormat("en-US", options).formatToParts(new Date(ms));
  }
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    date: `${get("year")}-${pad(get("month"))}-${pad(get("day"))}`,
    time: `${pad(get("hour") % 24)}:${pad(get("minute"))}`,
  };
}

/** `YYYY-MM-DD` shifted by whole days. */
export function addDays(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export interface BillingWindow {
  checkInMs: number;
  checkOutMs: number;
  minutes: number;
  /** The end time falls on the next day. */
  overnight: boolean;
}

/** The instants the form describes, or null while a field is empty or malformed. */
export function billingWindow(form: FinishForm, timeZone: string | null | undefined): BillingWindow | null {
  if (!form.date || !form.start || !form.end) return null;
  const checkInMs = zonedStartMs(form.date, form.start, timeZone);
  let checkOutMs = zonedStartMs(form.date, form.end, timeZone);
  if (checkInMs === null || checkOutMs === null) return null;
  let overnight = false;
  if (checkOutMs <= checkInMs) {
    const nextDay = zonedStartMs(addDays(form.date, 1), form.end, timeZone);
    if (nextDay !== null && nextDay - checkInMs <= MAX_BILLING_MINUTES * MINUTE) {
      checkOutMs = nextDay;
      overnight = true;
    }
  }
  return { checkInMs, checkOutMs, minutes: Math.round((checkOutMs - checkInMs) / MINUTE), overnight };
}

/**
 * Prefill for the Finish job sheet: the BFF's suggestion (check-in → now),
 * unless that window breaks the billing rules (e.g. the Welper checked in
 * late, or is finishing long after the scheduled end), in which case start
 * from the scheduled times, which are always billable once they've passed.
 */
export function initialFinishForm(
  suggestion: { suggestedBillingCheckInAt: string; suggestedBillingCheckOutAt: string },
  booking: ScheduleBooking,
  now: number = Date.now(),
): FinishForm {
  const suggested = formFromSuggestion(suggestion, booking.timezoneName);
  if (!validateFinishForm(suggested, booking, now).error) return suggested;
  if (booking.scheduledDate && booking.scheduledStartTime && booking.scheduledEndTime) {
    const scheduled: FinishForm = {
      date: booking.scheduledDate.slice(0, 10),
      start: booking.scheduledStartTime.slice(0, 5),
      end: booking.scheduledEndTime.slice(0, 5),
    };
    if (!validateFinishForm(scheduled, booking, now).error) return scheduled;
  }
  return suggested;
}

/** Prefill from the draft's suggestion, snapped to the 15-minute grid with the 1-hour minimum. */
export function formFromSuggestion(
  suggestion: { suggestedBillingCheckInAt: string; suggestedBillingCheckOutAt: string },
  timeZone: string | null | undefined,
): FinishForm {
  const checkIn = new Date(suggestion.suggestedBillingCheckInAt);
  const checkOut = new Date(suggestion.suggestedBillingCheckOutAt);
  if (Number.isNaN(checkIn.getTime()) || Number.isNaN(checkOut.getTime())) return EMPTY_FINISH_FORM;
  const snapped = snapReceiptBillingWindow(checkIn, checkOut);
  const start = zonedParts(snapped.checkIn.getTime(), timeZone);
  const end = zonedParts(snapped.checkOut.getTime(), timeZone);
  return { date: start.date, start: start.time, end: end.time };
}

/**
 * A new start time. Keeps at least the 1-hour minimum by pushing the end out
 * (as web's billing pickers do); fills the end when it's empty.
 */
export function withStart(form: FinishForm, start: string, timeZone: string | null | undefined): FinishForm {
  const next = { ...form, start };
  if (!next.date) return next;
  const checkInMs = zonedStartMs(next.date, start, timeZone);
  if (checkInMs === null) return next;
  const window = billingWindow(next, timeZone);
  if (!next.end || !window || window.minutes < MIN_BOOKING_DURATION_MINUTES) {
    next.end = zonedParts(checkInMs + MIN_BOOKING_DURATION_MINUTES * MINUTE, timeZone).time;
  }
  return next;
}

export type FinishError =
  | "required"
  | "endBeforeStart"
  | "minDuration"
  | "maxDuration"
  | "grid"
  | "checkInTooEarly"
  | "checkOutTooLate"
  | "checkOutFuture";

export interface FinishValidation {
  window: BillingWindow | null;
  error: FinishError | null;
  /** Which field the message belongs under. */
  field: keyof FinishForm | null;
}

type ScheduleBooking = Pick<BookingItem, "scheduledDate" | "scheduledStartTime" | "scheduledEndTime" | "timezoneName">;

/** The BFF's receipt rules, checked before asking for a preview or submitting. */
export function validateFinishForm(
  form: FinishForm,
  booking: ScheduleBooking,
  now: number = Date.now(),
): FinishValidation {
  const zone = booking.timezoneName;
  const fail = (error: FinishError, field: keyof FinishForm, window: BillingWindow | null): FinishValidation => ({
    window,
    error,
    field,
  });
  if (!form.date) return fail("required", "date", null);
  if (!form.start) return fail("required", "start", null);
  if (!form.end) return fail("required", "end", null);
  const window = billingWindow(form, zone);
  if (!window) return fail("required", "start", null);
  if (window.checkOutMs <= window.checkInMs) return fail("endBeforeStart", "end", window);
  if (window.minutes < MIN_BOOKING_DURATION_MINUTES) return fail("minDuration", "end", window);
  if (window.minutes > MAX_BILLING_MINUTES) return fail("maxDuration", "end", window);
  const step = RECEIPT_BILLING_STEP_MINUTES * MINUTE;
  if (window.checkInMs % step !== 0) return fail("grid", "start", window);
  if (window.checkOutMs % step !== 0) return fail("grid", "end", window);

  // Same rule as the BFF: only when the booking has a full schedule.
  if (booking.scheduledDate && booking.scheduledStartTime && booking.scheduledEndTime) {
    const scheduledStart = zonedStartMs(booking.scheduledDate, booking.scheduledStartTime, zone);
    const scheduledEnd = zonedStartMs(booking.scheduledDate, booking.scheduledEndTime, zone);
    if (scheduledStart !== null && window.checkInMs < scheduledStart - BILLING_EARLY_START_MINUTES * MINUTE) {
      return fail("checkInTooEarly", "start", window);
    }
    if (scheduledEnd !== null && window.checkOutMs > scheduledEnd + BILLING_LATE_END_MINUTES * MINUTE) {
      return fail("checkOutTooLate", "end", window);
    }
  }
  if (window.checkOutMs > now + BILLING_FUTURE_GRACE_MINUTES * MINUTE) return fail("checkOutFuture", "end", window);
  return { window, error: null, field: null };
}

/** Preview params for the draft endpoint (both times), or null while the form is invalid. */
export function previewParams(validation: FinishValidation): { billingCheckInAt: string; billingCheckOutAt: string } | null {
  if (validation.error || !validation.window) return null;
  return {
    billingCheckInAt: new Date(validation.window.checkInMs).toISOString(),
    billingCheckOutAt: new Date(validation.window.checkOutMs).toISOString(),
  };
}

/** The receipt POST body, or null while the form is invalid. */
export function buildReceiptPayload(validation: FinishValidation, notes: string): SubmitServiceReceiptParams | null {
  const times = previewParams(validation);
  if (!times) return null;
  const trimmed = notes.trim().slice(0, RECEIPT_NOTES_MAX);
  return trimmed ? { ...times, notes: trimmed } : times;
}

/** How much the receipt total goes over the original card hold (0 when it doesn't, or there's no hold). */
export function extraOverHoldCents(totalCents: number, holdCents: number | null | undefined): number {
  if (!holdCents || holdCents <= 0) return 0;
  return Math.max(0, totalCents - holdCents);
}
