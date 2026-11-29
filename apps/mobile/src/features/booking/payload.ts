import type { CreateBookingParams, ServiceQuestion } from "@welpco/api-client/services/booking-service";
import { buildBookingAnswersPayload } from "@welpco/api-client/services/service-questions-utils";
import { draftDurationMinutes, type BookingDraft } from "./draft";

export interface ActivePromo {
  code: string;
  revision: string;
}

export interface PayloadContext {
  /** Clock for the timezone offset (injectable for tests). */
  now?: Date;
  /** IANA zone; defaults to the device's. */
  timeZone?: string;
}

/** Device IANA time zone, e.g. "America/Toronto". */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "";
  }
}

/**
 * `POST /api/bookings` body from a complete draft. Returns null while the
 * draft is missing something the BFF requires. The address is never sent:
 * the BFF always uses the customer's profile home address.
 */
export function buildCreateBookingPayload(
  draft: BookingDraft,
  serviceQuestions: ServiceQuestion[],
  promo: ActivePromo | null | undefined,
  context: PayloadContext = {},
): CreateBookingParams | null {
  const { welperId, offeringId, categoryId, date, startTime, endTime } = draft;
  const durationMinutes = draftDurationMinutes(draft);
  if (!welperId || !offeringId || !categoryId || !date || !startTime || !endTime || durationMinutes === null) {
    return null;
  }

  const now = context.now ?? new Date();
  const timeZone = context.timeZone ?? deviceTimeZone();
  const notes = draft.notes.trim();

  return {
    welperId,
    offeringId,
    serviceQuestionCategoryId: categoryId,
    // Visible answers only, plus the schedule-duplicate questions filled
    // from the "When" step (same as web).
    answers: buildBookingAnswersPayload(serviceQuestions, draft.answers, { scheduledDate: date, startTime }),
    scheduledDate: date,
    scheduledStartTime: startTime,
    scheduledEndTime: endTime,
    durationMinutes,
    ...(notes ? { notes } : {}),
    ...(promo ? { promoCode: promo.code, promoRevision: promo.revision } : {}),
    timezoneOffsetMinutes: -now.getTimezoneOffset(),
    ...(timeZone ? { timezoneName: timeZone } : {}),
  };
}
