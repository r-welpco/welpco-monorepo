import { z } from "zod";

/**
 * Booking date and time step. Rules mirror the BFF create-booking DTO:
 * `scheduledDate` YYYY-MM-DD, `scheduledStartTime`/`scheduledEndTime` HH:mm,
 * end after start, duration 60–720 minutes. The date must not be before
 * today at the service location.
 */

export const BOOKING_MIN_DURATION_MINUTES = 60;
export const BOOKING_MAX_DURATION_MINUTES = 720;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;

function isRealDate(value: string): boolean {
  const match = DATE_ONLY.exec(value);
  if (!match) return false;
  const [y, mo, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(y, mo - 1, d, 12);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d;
}

function localIsoDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function toMinutes(time: string): number {
  const [h, m] = time.split(":");
  return Number(h) * 60 + Number(m);
}

export interface BookingTimesMessages {
  dateRequired: string;
  dateInvalid: string;
  /** Date before today (local). */
  datePast: string;
  startTimeRequired: string;
  endTimeRequired: string;
  /** Not HH:mm. */
  timeInvalid: string;
  /** End is not after start. */
  endBeforeStart: string;
  /** Shorter than 60 minutes. */
  durationTooShort: string;
  /** Longer than 720 minutes. */
  durationTooLong: string;
}

export interface BookingTimesSchemaOptions {
  /** Injectable clock for tests; "today" is its local calendar date. */
  now?: () => Date;
  /** YYYY-MM-DD at the service address, when known. */
  today?: string;
}

export function createBookingTimesSchema(m: BookingTimesMessages, options: BookingTimesSchemaOptions = {}) {
  const now = options.now ?? (() => new Date());
  return z
    .object({
      /** YYYY-MM-DD */
      scheduledDate: z.string().min(1, m.dateRequired),
      /** HH:mm */
      startTime: z.string().min(1, m.startTimeRequired),
      /** HH:mm */
      endTime: z.string().min(1, m.endTimeRequired),
    })
    .superRefine((values, ctx) => {
      if (values.scheduledDate) {
        if (!isRealDate(values.scheduledDate)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["scheduledDate"], message: m.dateInvalid });
        } else if (values.scheduledDate < (options.today ?? localIsoDate(now()))) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["scheduledDate"], message: m.datePast });
        }
      }
      const startOk = HH_MM.test(values.startTime);
      const endOk = HH_MM.test(values.endTime);
      if (values.startTime && !startOk) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["startTime"], message: m.timeInvalid });
      }
      if (values.endTime && !endOk) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endTime"], message: m.timeInvalid });
      }
      if (!startOk || !endOk) return;
      const duration = toMinutes(values.endTime) - toMinutes(values.startTime);
      if (duration <= 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endTime"], message: m.endBeforeStart });
      } else if (duration < BOOKING_MIN_DURATION_MINUTES) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endTime"], message: m.durationTooShort });
      } else if (duration > BOOKING_MAX_DURATION_MINUTES) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endTime"], message: m.durationTooLong });
      }
    });
}

export type BookingTimesFormValues = z.infer<ReturnType<typeof createBookingTimesSchema>>;
