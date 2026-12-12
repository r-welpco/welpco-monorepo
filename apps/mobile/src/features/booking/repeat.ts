import type { CreateBookingSeriesParams } from "@welpco/api-client/services/booking-series-service";
import type { BookingDraft } from "./draft";

/** Recurring bookings (weekly or every two weeks), same rules as web. */

type RepeatDraft = Pick<BookingDraft, "date" | "repeatEvery" | "repeatEnds" | "repeatEndDate">;

export type RepeatPayload = Pick<CreateBookingSeriesParams, "intervalWeeks" | "maxVisits" | "endDate">;

function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, (month ?? 1) - 1, (day ?? 1) + days)).toISOString().slice(0, 10);
}

export function isRepeating(draft: Pick<BookingDraft, "repeatEvery">): boolean {
  return draft.repeatEvery !== "none";
}

/** The first day an end date may be: it has to leave room for a second visit. */
export function earliestRepeatEnd(draft: Pick<BookingDraft, "date" | "repeatEvery">): string | null {
  if (!draft.date || draft.repeatEvery === "none") return null;
  return addDays(draft.date, Number(draft.repeatEvery) * 7);
}

/** What is wrong with the chosen end date, if anything. */
export function repeatEndProblem(draft: RepeatDraft): "missing" | "tooSoon" | null {
  if (draft.repeatEvery === "none" || draft.repeatEnds !== "date") return null;
  if (!draft.repeatEndDate) return "missing";
  const earliest = earliestRepeatEnd(draft);
  return earliest && draft.repeatEndDate < earliest ? "tooSoon" : null;
}

/** Extra fields for `POST /api/booking-series`, or null for a one-time booking. */
export function buildRepeatPayload(draft: RepeatDraft): RepeatPayload | null {
  if (draft.repeatEvery === "none" || repeatEndProblem(draft)) return null;
  const intervalWeeks = draft.repeatEvery === "2" ? 2 : 1;
  if (draft.repeatEnds === "date") return { intervalWeeks, endDate: draft.repeatEndDate ?? undefined };
  if (draft.repeatEnds === "open") return { intervalWeeks };
  return { intervalWeeks, maxVisits: Number(draft.repeatEnds) };
}
