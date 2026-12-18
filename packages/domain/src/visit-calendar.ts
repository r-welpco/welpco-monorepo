import { type BookingWindow, timeZoneOffsetMs, zonedStartMs } from "./booking-window";
import { parseDateOnly } from "./date-only";

// Export only the selected occurrence. Never hand the whole booking to a calendar provider.
export function visitCalendarEvent(booking: BookingWindow & { id: string }, service: string, now: number) {
  const { id, status, scheduledDate: day, scheduledStartTime: start, scheduledEndTime: end, timezoneName: zone } = booking;
  if (status !== "accepted" || !zone || !day || !parseDateOnly(day) || !start || !end || !/^[\w-]{1,64}$/.test(id)) return null;
  const clock = /^([01]\d|2[0-3]):[0-5]\d(?::00)?$/;
  if (!clock.test(start) || !clock.test(end)) return null;
  const from = zonedStartMs(day, start, zone);
  const until = zonedStartMs(day, end, zone);
  if (from == null || until == null || from <= now || until <= from) return null;

  // A missing hour at a DST change or an unknown zone must not silently shift the appointment.
  try {
    if (from + timeZoneOffsetMs(zone, from) !== Date.parse(day + "T" + start + "Z") ||
        until + timeZoneOffsetMs(zone, until) !== Date.parse(day + "T" + end + "Z")) return null;
  } catch {
    return null;
  }

  const label = service.replace(/\s+/g, " ").trim();
  return {
    id,
    title: label ? "Welpco · " + label : "Welpco",
    startDate: new Date(from),
    endDate: new Date(until),
    timeZone: zone,
  };
}

export type VisitCalendarEvent = NonNullable<ReturnType<typeof visitCalendarEvent>>;

function timestamp(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function googleCalendarUrl(event: VisitCalendarEvent) {
  return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(event.title) +
    "&dates=" + timestamp(event.startDate) + "/" + timestamp(event.endDate) + "&ctz=" + encodeURIComponent(event.timeZone);
}

// RFC 5545 folds at 75 UTF-8 bytes, counting the continuation space.
function foldLine(line: string) {
  let result = "";
  let bytes = 0;
  for (const character of line) {
    const code = character.codePointAt(0)!;
    const size = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += character;
    bytes += size;
  }
  return result;
}

export function visitCalendarFile(event: VisitCalendarEvent, createdAt: Date) {
  const title = event.title.replace(/([\\;,])/g, "\\$1").replace(/\r\n?|\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Welpco//Visits//EN", "BEGIN:VEVENT",
    "UID:" + event.id + "@welpco.com",
    "DTSTAMP:" + timestamp(createdAt),
    "DTSTART:" + timestamp(event.startDate),
    "DTEND:" + timestamp(event.endDate),
    "SUMMARY:" + title,
    "CLASS:PRIVATE", "END:VEVENT", "END:VCALENDAR", "",
  ].map(foldLine).join("\r\n");
}
